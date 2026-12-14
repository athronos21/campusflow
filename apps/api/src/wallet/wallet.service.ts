import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  InitiateWalletTransferDto,
  TopupWalletDto,
  VerifyWalletTopupDto,
  VerifyWalletTopupSchema,
} from '@campusflow/contracts';
import {
  VerifyEtService,
  PROVIDER_TO_BANK_MAP,
} from '../payments/verify-et.service';
import { writeAudit } from '../common/audit/audit';

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verifyEt: VerifyEtService,
  ) {}

  async getMyWallet(userId: string) {
    let wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      include: {
        entries: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            transaction: true,
          },
        },
      },
    });

    if (!wallet) {
      // Find user's campus membership
      const membership = await this.prisma.campusMembership.findFirst({
        where: { userId },
      });
      const campusId = membership?.campusId || (await this.prisma.campus.findFirst())?.id;
      if (!campusId) {
        throw new NotFoundException('No active campus found for user wallet');
      }

      wallet = await this.prisma.wallet.create({
        data: {
          userId,
          campusId,
          walletType: 'student',
          currency: 'ETB',
          balanceMinor: BigInt(0),
          status: 'active',
        },
        include: {
          entries: {
            include: { transaction: true },
          },
        },
      });
    }

    return {
      id: wallet.id,
      campusId: wallet.campusId,
      userId: wallet.userId,
      walletType: wallet.walletType,
      currency: wallet.currency,
      balanceMinor: wallet.balanceMinor.toString(),
      status: wallet.status,
      version: wallet.version,
      recentTransactions: wallet.entries.map((entry) => ({
        id: entry.id,
        transactionId: entry.transactionId,
        entryType: entry.entryType,
        amountMinor: entry.amountMinor.toString(),
        balanceAfter: entry.balanceAfter.toString(),
        referenceNumber: entry.transaction.referenceNumber,
        category: entry.transaction.category,
        state: entry.transaction.state,
        description: entry.transaction.description,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  async transfer(senderUserId: string, dto: InitiateWalletTransferDto) {
    const amountMinor = BigInt(dto.amountMinor.toString());
    if (amountMinor <= 0n) {
      throw new BadRequestException('Transfer amount must be greater than zero');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Get sender wallet with lock check
      const senderWallet = await tx.wallet.findUnique({
        where: { userId: senderUserId },
      });
      if (!senderWallet) {
        throw new NotFoundException('Sender wallet not found');
      }
      if (senderWallet.status !== 'active') {
        throw new BadRequestException('Sender wallet is not active');
      }
      if (senderWallet.balanceMinor < amountMinor) {
        throw new BadRequestException('Insufficient wallet balance');
      }

      // 2. Resolve recipient wallet
      // Can match phone number, student ID number, or user ID
      const recipientUser = await tx.user.findFirst({
        where: {
          OR: [
            { phone: dto.recipientIdentifier },
            { id: dto.recipientIdentifier.length === 36 ? dto.recipientIdentifier : undefined },
            { studentProfile: { studentIdNumber: dto.recipientIdentifier } },
          ],
        },
      });

      if (!recipientUser) {
        throw new NotFoundException(`Recipient '${dto.recipientIdentifier}' not found`);
      }
      if (recipientUser.id === senderUserId) {
        throw new BadRequestException('Cannot transfer funds to your own wallet');
      }

      let recipientWallet = await tx.wallet.findUnique({
        where: { userId: recipientUser.id },
      });
      if (!recipientWallet) {
        recipientWallet = await tx.wallet.create({
          data: {
            userId: recipientUser.id,
            campusId: senderWallet.campusId,
            walletType: 'student',
            currency: senderWallet.currency,
            balanceMinor: BigInt(0),
            status: 'active',
          },
        });
      }

      // 3. Compute balances
      const senderNewBalance = senderWallet.balanceMinor - amountMinor;
      const recipientNewBalance = recipientWallet.balanceMinor + amountMinor;

      // 4. Update sender wallet (optimistic lock guard)
      const updatedSender = await tx.wallet.updateMany({
        where: {
          id: senderWallet.id,
          version: senderWallet.version,
          balanceMinor: { gte: amountMinor },
        },
        data: {
          balanceMinor: senderNewBalance,
          version: { increment: 1 },
        },
      });
      if (updatedSender.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      // 5. Update recipient wallet (optimistic lock guard)
      const updatedRecipient = await tx.wallet.updateMany({
        where: {
          id: recipientWallet.id,
          version: recipientWallet.version,
        },
        data: {
          balanceMinor: recipientNewBalance,
          version: { increment: 1 },
        },
      });
      if (updatedRecipient.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      // 6. Record transaction and balanced ledger entries
      const referenceNumber = `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const transaction = await tx.walletTransaction.create({
        data: {
          campusId: senderWallet.campusId,
          referenceNumber,
          idempotencyKey: dto.idempotencyKey || null,
          category: 'p2p_transfer',
          state: 'succeeded',
          amountMinor,
          feeMinor: BigInt(0),
          currency: senderWallet.currency,
          description: dto.description || 'P2P Transfer',
          completedAt: new Date(),
          entries: {
            create: [
              {
                walletId: senderWallet.id,
                entryType: 'debit',
                amountMinor,
                currency: senderWallet.currency,
                balanceAfter: senderNewBalance,
              },
              {
                walletId: recipientWallet.id,
                entryType: 'credit',
                amountMinor,
                currency: recipientWallet.currency,
                balanceAfter: recipientNewBalance,
              },
            ],
          },
        },
      });

      await writeAudit(
        tx,
        {
          actorId: senderUserId,
          campusId: senderWallet.campusId,
          action: 'wallet.transfer',
          entityType: 'WalletTransaction',
          entityId: transaction.id,
        },
        { throwOnError: true },
      );

      return {
        success: true,
        referenceNumber: transaction.referenceNumber,
        amountMinor: amountMinor.toString(),
        currency: transaction.currency,
        senderBalanceAfter: senderNewBalance.toString(),
        recipientName: recipientUser.displayName,
        createdAt: transaction.createdAt.toISOString(),
      };
    });
  }

  async topup(userId: string, dto: TopupWalletDto, userRoles: string[] = []) {
    const amountMinor = BigInt(dto.amountMinor.toString());
    if (amountMinor <= 0n) {
      throw new BadRequestException('Top-up amount must be greater than zero');
    }

    // SECURITY: Only admins can directly top-up wallets
    // Regular users must use payment initialization and verified webhook
    const isAdmin = userRoles.includes('campus_admin');
    if (!isAdmin) {
      throw new BadRequestException('Direct wallet top-up requires admin privileges. Use payment initialization instead.');
    }

    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({
        where: { userId },
      });
      if (!wallet) {
        throw new NotFoundException('User wallet not found');
      }

      // Get campus treasury clearing account
      let treasuryWallet = await tx.wallet.findFirst({
        where: { campusId: wallet.campusId, walletType: 'campus_treasury' },
      });
      if (!treasuryWallet) {
        treasuryWallet = await tx.wallet.create({
          data: {
            campusId: wallet.campusId,
            walletType: 'campus_treasury',
            currency: 'ETB',
            balanceMinor: BigInt(500000000),
            status: 'active',
          },
        });
      }

      // SECURITY: Enforce treasury balance constraint
      if (treasuryWallet.balanceMinor < amountMinor) {
        throw new BadRequestException('Insufficient treasury balance for top-up');
      }

      const newStudentBalance = wallet.balanceMinor + amountMinor;
      const newTreasuryBalance = treasuryWallet.balanceMinor - amountMinor;

      // Update student wallet with optimistic lock
      const updatedStudent = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          version: wallet.version,
        },
        data: {
          balanceMinor: newStudentBalance,
          version: { increment: 1 },
        },
      });
      if (updatedStudent.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      // Update treasury clearing wallet with optimistic lock
      const updatedTreasury = await tx.wallet.updateMany({
        where: {
          id: treasuryWallet.id,
          version: treasuryWallet.version,
          balanceMinor: { gte: amountMinor },
        },
        data: {
          balanceMinor: newTreasuryBalance,
          version: { increment: 1 },
        },
      });
      if (updatedTreasury.count === 0) {
        throw new BadRequestException('Concurrent treasury transaction conflict. Please retry.');
      }

      // Idempotency: check for existing transaction with same idempotency key
      // TODO: Add idempotencyKey to WalletTransaction model and DTO
      // For now, skip this check

      // Create double-entry transaction
      const category =
        dto.provider === 'telebirr'
          ? 'topup_telebirr'
          : dto.provider === 'cbe_birr'
          ? 'topup_cbe_birr'
          : 'topup_chapa';

      const referenceNumber = `TOPUP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const transaction = await tx.walletTransaction.create({
        data: {
          campusId: wallet.campusId,
          referenceNumber,
          category,
          state: 'succeeded',
          amountMinor,
          feeMinor: BigInt(0),
          currency: wallet.currency,
          description: `Admin top-up: ${dto.provider.toUpperCase()}`,
          completedAt: new Date(),
          entries: {
            create: [
              {
                walletId: wallet.id,
                entryType: 'credit',
                amountMinor,
                currency: wallet.currency,
                balanceAfter: newStudentBalance,
              },
              {
                walletId: treasuryWallet.id,
                entryType: 'debit',
                amountMinor,
                currency: treasuryWallet.currency,
                balanceAfter: newTreasuryBalance,
              },
            ],
          },
        },
      });

      await writeAudit(
        tx,
        {
          actorId: userId,
          campusId: wallet.campusId,
          action: 'wallet.admin_topup',
          entityType: 'WalletTransaction',
          entityId: transaction.id,
        },
        { throwOnError: true },
      );

      return {
        success: true,
        referenceNumber: transaction.referenceNumber,
        provider: dto.provider,
        amountMinor: amountMinor.toString(),
        balanceMinor: newStudentBalance.toString(),
        currency: wallet.currency,
        completedAt: transaction.completedAt?.toISOString(),
      };
    });
  }

  async verifyAndTopup(userId: string, dto: VerifyWalletTopupDto) {
    const parsedResult = VerifyWalletTopupSchema.safeParse(dto);
    if (!parsedResult.success) {
      throw new BadRequestException(
        parsedResult.error.errors[0]?.message || 'Invalid top-up verification payload',
      );
    }

    const parsed = parsedResult.data;
    const bank = PROVIDER_TO_BANK_MAP[parsed.provider];
    if (!bank) {
      throw new BadRequestException(`Unsupported payment provider: ${parsed.provider}`);
    }

    const idempotencyKey = `topup:${parsed.provider}:${parsed.reference}`;
    const existingTx = await this.prisma.walletTransaction.findUnique({
      where: { idempotencyKey },
    });
    if (existingTx) {
      throw new BadRequestException('This payment reference has already been redeemed');
    }

    const amountMinor = BigInt(parsed.amountMinor.toString());
    const gatewayMode = process.env.PAYMENT_GATEWAY_MODE || 'simulation';
    if (gatewayMode !== 'simulation') {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { displayName: true, phone: true },
      });
      if (!user) {
        throw new NotFoundException('User account not found');
      }

      const verifyResult = await this.verifyEt.verifyPayment(
        parsed.provider,
        parsed.reference,
        amountMinor,
        {
          // CBE Birr requires the payer's phone; fall back to the account phone.
          phone: parsed.phone ?? user.phone ?? undefined,
          accountNumber: parsed.accountNumber,
          accountSuffix: parsed.accountSuffix,
          // Optionally enforce that the money reached the CampusFlow account.
          settlementAccount: process.env.VERIFY_ET_SETTLEMENT_ACCOUNT || undefined,
        },
      );

      if (verifyResult.status === 'pending') {
        throw new BadRequestException(
          'The bank has not confirmed this payment yet. Wait a few seconds and submit the same reference again.',
        );
      }
      if (verifyResult.status !== 'verified') {
        const detail = verifyResult.data?.errorMessage;
        throw new BadRequestException(
          detail || `Payment verification status is '${verifyResult.status}'`,
        );
      }

      if (verifyResult.data?.currency && verifyResult.data.currency !== 'ETB') {
        throw new BadRequestException(
          `Payment currency (${verifyResult.data.currency}) is not ETB`,
        );
      }

      const amountCheck = this.verifyEt.crossCheckAmount(verifyResult, amountMinor);
      if (!amountCheck.matched) {
        throw new BadRequestException(
          `Verified payment amount (${amountCheck.verifiedAmountMinor.toString()}) does not match requested amount (${amountMinor.toString()})`,
        );
      }

      const nameCheck = this.verifyEt.verifySenderFullNameMatch(
        verifyResult.data?.sender,
        user.displayName,
      );
      if (!nameCheck.matched) {
        throw new BadRequestException(
          `Sender full name (${nameCheck.senderName || 'unavailable'}) does not match your account full name (${user.displayName})`,
        );
      }
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
      let wallet = await tx.wallet.findUnique({
        where: { userId },
      });

      if (!wallet) {
        const membership = await tx.campusMembership.findFirst({
          where: { userId },
        });
        const campusId =
          membership?.campusId ||
          (await tx.campus.findFirst({ where: { isActive: true } }))?.id ||
          (await tx.campus.findFirst())?.id;
        if (!campusId) {
          throw new NotFoundException('No active campus found for user wallet');
        }

        wallet = await tx.wallet.create({
          data: {
            userId,
            campusId,
            walletType: 'student',
            currency: 'ETB',
            balanceMinor: 0n,
            status: 'active',
          },
        });
      }

      if (wallet.status !== 'active') {
        throw new BadRequestException('Wallet is not active');
      }

      const newBalance = wallet.balanceMinor + amountMinor;
      const updatedWallet = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          version: wallet.version,
        },
        data: {
          balanceMinor: newBalance,
          version: { increment: 1 },
        },
      });
      if (updatedWallet.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      const referenceNumber = `TOPUP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const txRecord = await tx.walletTransaction.create({
        data: {
          campusId: wallet.campusId,
          referenceNumber,
          idempotencyKey,
          category: 'topup_bank',
          state: 'succeeded',
          amountMinor,
          feeMinor: 0n,
          currency: wallet.currency,
          description: `Wallet top-up via ${bank.toUpperCase()} (${parsed.reference})`,
          completedAt: new Date(),
        },
      });

      await tx.ledgerEntry.create({
        data: {
          transactionId: txRecord.id,
          walletId: wallet.id,
          entryType: 'credit',
          amountMinor,
          currency: wallet.currency,
          balanceAfter: newBalance,
        },
      });

      await writeAudit(
        tx,
        {
          actorId: userId,
          campusId: wallet.campusId,
          action: 'wallet.topup_verified',
          entityType: 'WalletTransaction',
          entityId: txRecord.id,
        },
        { throwOnError: true },
      );

      return {
        success: true,
        referenceNumber: txRecord.referenceNumber,
        provider: parsed.provider,
        bank,
        amountMinor: amountMinor.toString(),
        balanceMinor: newBalance.toString(),
        currency: wallet.currency,
        completedAt: txRecord.completedAt?.toISOString(),
      };
      });
    } catch (err: any) {
      // The unique index on idempotencyKey is the real guard against double
      // redemption when two requests race past the findUnique check above.
      if (err?.code === 'P2002') {
        throw new BadRequestException('This payment reference has already been redeemed');
      }
      throw err;
    }
  }

  async payOrderFromWallet(userId: string, orderId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { business: true },
      });
      if (!order) {
        throw new NotFoundException('Order not found');
      }
      if (order.customerId !== userId) {
        throw new BadRequestException('You can only pay for your own orders');
      }
      if (order.paymentStatus === 'paid') {
        throw new BadRequestException('Order is already paid');
      }
      if (order.status === 'cancelled' || order.status === 'rejected') {
        throw new BadRequestException(`Order is ${order.status} and cannot be paid`);
      }

      const buyerFee = order.feeMinor;
      const merchantFee = order.merchantFeeMinor;
      const totalDebit = order.totalMinor;
      const merchantCredit = order.subtotalMinor - merchantFee;
      const platformFeeCredit = buyerFee + merchantFee;

      if (merchantCredit < 0n) {
        throw new BadRequestException('Invalid order fee configuration');
      }

      const studentWallet = await tx.wallet.findUnique({
        where: { userId },
      });
      if (
        !studentWallet ||
        studentWallet.status !== 'active' ||
        studentWallet.balanceMinor < totalDebit
      ) {
        throw new BadRequestException('Insufficient wallet balance');
      }

      let merchantWallet = await tx.wallet.findFirst({
        where: { businessId: order.businessId },
      });
      if (!merchantWallet) {
        merchantWallet = await tx.wallet.create({
          data: {
            campusId: order.campusId,
            businessId: order.businessId,
            walletType: 'merchant',
            currency: order.currency,
            balanceMinor: 0n,
            status: 'active',
          },
        });
      }

      let systemFeeWallet = await tx.wallet.findFirst({
        where: { campusId: order.campusId, walletType: 'system_fee' },
      });
      if (!systemFeeWallet) {
        systemFeeWallet = await tx.wallet.create({
          data: {
            campusId: order.campusId,
            walletType: 'system_fee',
            currency: order.currency,
            balanceMinor: 0n,
            status: 'active',
          },
        });
      }

      const newStudentBalance = studentWallet.balanceMinor - totalDebit;
      const newMerchantBalance = merchantWallet.balanceMinor + merchantCredit;
      const newSystemFeeBalance = systemFeeWallet.balanceMinor + platformFeeCredit;

      const updatedStudent = await tx.wallet.updateMany({
        where: {
          id: studentWallet.id,
          version: studentWallet.version,
          balanceMinor: { gte: totalDebit },
        },
        data: {
          balanceMinor: newStudentBalance,
          version: { increment: 1 },
        },
      });
      if (updatedStudent.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      const updatedMerchant = await tx.wallet.updateMany({
        where: {
          id: merchantWallet.id,
          version: merchantWallet.version,
        },
        data: {
          balanceMinor: newMerchantBalance,
          version: { increment: 1 },
        },
      });
      if (updatedMerchant.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      const updatedSystemFee = await tx.wallet.updateMany({
        where: {
          id: systemFeeWallet.id,
          version: systemFeeWallet.version,
        },
        data: {
          balanceMinor: newSystemFeeBalance,
          version: { increment: 1 },
        },
      });
      if (updatedSystemFee.count === 0) {
        throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
      }

      const referenceNumber = `PAY-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const txRecord = await tx.walletTransaction.create({
        data: {
          campusId: order.campusId,
          referenceNumber,
          category: 'merchant_payment',
          state: 'succeeded',
          amountMinor: totalDebit,
          feeMinor: platformFeeCredit,
          currency: order.currency,
          description: `Wallet payment for order ${order.id}`,
          completedAt: new Date(),
        },
      });

      await tx.ledgerEntry.create({
        data: {
          transactionId: txRecord.id,
          walletId: studentWallet.id,
          entryType: 'debit',
          amountMinor: totalDebit,
          currency: order.currency,
          balanceAfter: newStudentBalance,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          transactionId: txRecord.id,
          walletId: merchantWallet.id,
          entryType: 'credit',
          amountMinor: merchantCredit,
          currency: order.currency,
          balanceAfter: newMerchantBalance,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          transactionId: txRecord.id,
          walletId: systemFeeWallet.id,
          entryType: 'credit',
          amountMinor: platformFeeCredit,
          currency: order.currency,
          balanceAfter: newSystemFeeBalance,
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'paid' },
      });

      await tx.payment.create({
        data: {
          orderId: order.id,
          walletId: studentWallet.id,
          walletTransactionId: txRecord.id,
          provider: 'wallet',
          providerReference: txRecord.referenceNumber,
          amountMinor: totalDebit,
          currency: order.currency,
          status: 'paid',
        },
      });

      await writeAudit(
        tx,
        {
          actorId: userId,
          campusId: order.campusId,
          action: 'wallet.order_payment',
          entityType: 'Order',
          entityId: order.id,
        },
        { throwOnError: true },
      );

      return {
        success: true,
        orderId: order.id,
        totalDebitedMinor: totalDebit.toString(),
        buyerFeeMinor: buyerFee.toString(),
        merchantFeeMinor: merchantFee.toString(),
        newBalanceMinor: newStudentBalance.toString(),
        referenceNumber: txRecord.referenceNumber,
      };
    });
  }

  /**
   * Reverse a wallet-funded order payment inside the caller's transaction.
   *
   * Must run in the same transaction that cancels the order so a crash cannot
   * leave money debited without a refund (or vice versa). Only ledger-funded
   * ("wallet") payments can be reversed here; gateway payments are held by the
   * provider and must be refunded there first.
   */
  async refundOrderPaymentInTx(tx: any, order: any, actorId?: string): Promise<{ referenceNumber: string; refundedMinor: bigint }> {
    if (order.paymentStatus !== 'paid') {
      throw new BadRequestException('Order is not paid; nothing to refund');
    }

    const payment = await tx.payment.findFirst({
      where: { orderId: order.id, status: 'paid' },
      orderBy: { createdAt: 'desc' },
    });
    if (!payment) {
      throw new BadRequestException('No paid transaction found for this order');
    }
    if (payment.provider !== 'wallet') {
      throw new BadRequestException(
        `Order was paid via ${payment.provider}. Refund it through the provider before cancelling.`,
      );
    }

    const totalRefund = order.totalMinor as bigint;
    const merchantFee = order.merchantFeeMinor as bigint;
    const buyerFee = order.feeMinor as bigint;
    const merchantReversal = order.subtotalMinor - merchantFee;
    const platformFeeReversal = buyerFee + merchantFee;

    const studentWallet = await tx.wallet.findUnique({ where: { userId: order.customerId } });
    const merchantWallet = await tx.wallet.findFirst({ where: { businessId: order.businessId } });
    const systemFeeWallet = await tx.wallet.findFirst({
      where: { campusId: order.campusId, walletType: 'system_fee' },
    });

    if (!studentWallet || !merchantWallet || !systemFeeWallet) {
      throw new NotFoundException('Wallet required for the refund is missing');
    }
    if (merchantWallet.balanceMinor < merchantReversal) {
      throw new BadRequestException('Merchant wallet balance is insufficient to refund this order');
    }
    if (systemFeeWallet.balanceMinor < platformFeeReversal) {
      throw new BadRequestException('System fee wallet balance is insufficient to refund this order');
    }

    const newStudentBalance = studentWallet.balanceMinor + totalRefund;
    const newMerchantBalance = merchantWallet.balanceMinor - merchantReversal;
    const newSystemFeeBalance = systemFeeWallet.balanceMinor - platformFeeReversal;

    const studentUpdate = await tx.wallet.updateMany({
      where: { id: studentWallet.id, version: studentWallet.version },
      data: { balanceMinor: newStudentBalance, version: { increment: 1 } },
    });
    if (studentUpdate.count === 0) {
      throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
    }

    const merchantUpdate = await tx.wallet.updateMany({
      where: {
        id: merchantWallet.id,
        version: merchantWallet.version,
        balanceMinor: { gte: merchantReversal },
      },
      data: { balanceMinor: newMerchantBalance, version: { increment: 1 } },
    });
    if (merchantUpdate.count === 0) {
      throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
    }

    const systemFeeUpdate = await tx.wallet.updateMany({
      where: {
        id: systemFeeWallet.id,
        version: systemFeeWallet.version,
        balanceMinor: { gte: platformFeeReversal },
      },
      data: { balanceMinor: newSystemFeeBalance, version: { increment: 1 } },
    });
    if (systemFeeUpdate.count === 0) {
      throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
    }

    const referenceNumber = `REFUND-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    await tx.walletTransaction.create({
      data: {
        campusId: order.campusId,
        referenceNumber,
        category: 'refund',
        state: 'succeeded',
        amountMinor: totalRefund,
        feeMinor: BigInt(0),
        currency: order.currency,
        description: `Refund for cancelled order ${order.id}`,
        completedAt: new Date(),
        entries: {
          create: [
            {
              walletId: studentWallet.id,
              entryType: 'credit',
              amountMinor: totalRefund,
              currency: order.currency,
              balanceAfter: newStudentBalance,
            },
            {
              walletId: merchantWallet.id,
              entryType: 'debit',
              amountMinor: merchantReversal,
              currency: order.currency,
              balanceAfter: newMerchantBalance,
            },
            {
              walletId: systemFeeWallet.id,
              entryType: 'debit',
              amountMinor: platformFeeReversal,
              currency: order.currency,
              balanceAfter: newSystemFeeBalance,
            },
          ],
        },
      },
    });

    await tx.payment.updateMany({
      where: { orderId: order.id, status: 'paid' },
      data: { status: 'refunded' },
    });

    await writeAudit(
      tx,
      {
        actorId: actorId ?? null,
        campusId: order.campusId,
        action: 'wallet.refund',
        entityType: 'Order',
        entityId: order.id,
      },
      { throwOnError: true },
    );

    return { referenceNumber, refundedMinor: totalRefund };
  }
}
