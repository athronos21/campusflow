import { Test, TestingModule } from '@nestjs/testing';
import { WalletService } from '../src/wallet/wallet.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { VerifyEtService } from '../src/payments/verify-et.service';
import {
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

describe('WalletService', () => {
  let service: WalletService;
  let prisma: PrismaService;

  const senderWallet = {
    id: 'wallet-1',
    userId: 'user-1',
    campusId: 'campus-1',
    walletType: 'student',
    currency: 'ETB',
    balanceMinor: BigInt(100000),
    status: 'active',
    version: 1,
  };

  const recipientUser = {
    id: 'user-2',
    displayName: 'Recipient User',
    phone: '+251922334455',
    studentProfile: { studentIdNumber: 'HU-12345' },
  };

  const recipientWallet = {
    id: 'wallet-2',
    userId: 'user-2',
    campusId: 'campus-1',
    walletType: 'student',
    currency: 'ETB',
    balanceMinor: BigInt(50000),
    status: 'active',
    version: 1,
  };

  beforeEach(async () => {
    const mockPrisma = {
      wallet: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
      walletTransaction: {
        create: jest.fn(),
        findUnique: jest.fn(),
      },
      ledgerEntry: {
        create: jest.fn(),
      },
      order: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      payment: {
        create: jest.fn(),
      },
      campusMembership: {
        findFirst: jest.fn(),
      },
      campus: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const mockVerifyEt = {
      verifyPayment: jest.fn(),
      crossCheckAmount: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WalletService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: VerifyEtService, useValue: mockVerifyEt },
      ],
    }).compile();

    service = module.get<WalletService>(WalletService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('getMyWallet', () => {
    it('should return existing wallet with entries', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        entries: [],
      });

      const result = await service.getMyWallet('user-1');

      expect(result.balanceMinor).toBe('100000');
      expect(result.userId).toBe('user-1');
      expect(result.status).toBe('active');
    });

    it('should create wallet if none exists', async () => {
      // Override findUnique to return null for this test
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValueOnce(null);
      (prisma.campusMembership.findFirst as jest.Mock).mockResolvedValue({
        campusId: 'campus-1',
      });
      (prisma.wallet.create as jest.Mock).mockResolvedValue({
        id: 'wallet-new',
        userId: 'user-1',
        campusId: 'campus-1',
        walletType: 'student',
        currency: 'ETB',
        balanceMinor: BigInt(0),
        status: 'active',
        version: 1,
        entries: [],
      });

      const result = await service.getMyWallet('user-1');

      expect(result.balanceMinor).toBe('0');
      expect(prisma.wallet.create).toHaveBeenCalled();
    });

    it('should throw NotFoundException if no campus found', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.campusMembership.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.campus.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.getMyWallet('user-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('transfer', () => {
    const dto = {
      recipientIdentifier: '+251922334455',
      amountMinor: '5000',
      description: 'P2P Transfer',
    };

    it('should execute a successful P2P transfer with double-entry ledger', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(recipientUser);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValueOnce(
        senderWallet,
      );
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(recipientWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.wallet.update as jest.Mock).mockResolvedValue({});
      (prisma.walletTransaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-1',
        referenceNumber: 'TXN-123',
        createdAt: new Date(),
      });

      const result = await service.transfer('user-1', dto as any);

      expect(result.success).toBe(true);
      expect(result.referenceNumber).toBeDefined();
      expect(result.senderBalanceAfter).toBe('95000');
      expect(prisma.wallet.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: senderWallet.id,
            version: senderWallet.version,
            balanceMinor: { gte: BigInt(5000) },
          }),
        }),
      );
    });

    it('should throw BadRequestException for insufficient balance', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        balanceMinor: BigInt(1000),
      });

      await expect(
        service.transfer('user-1', { ...dto, amountMinor: '5000' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if recipient not found', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException for self-transfer', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        ...recipientUser,
        id: 'user-1',
      });

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if sender wallet is not active', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        status: 'frozen',
      });

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException on concurrent transaction conflict', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(recipientUser);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(recipientWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('topup', () => {
    const dto = {
      provider: 'telebirr',
      amountMinor: '5000',
    };

    const treasuryWallet = {
      id: 'wallet-treasury',
      campusId: 'campus-1',
      walletType: 'campus_treasury',
      currency: 'ETB',
      balanceMinor: BigInt(500000000),
      status: 'active',
      version: 1,
    };

    it('should allow admin to top up a wallet', async () => {
      const userWallet = { ...senderWallet, userId: 'user-1' };

      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(userWallet);
      (prisma.wallet.findFirst as jest.Mock).mockResolvedValue(treasuryWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.walletTransaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-2',
        referenceNumber: 'TOPUP-123',
        completedAt: new Date(),
      });

      const result = await service.topup('user-1', dto as any, [
        'campus_admin',
      ]);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('telebirr');
      expect(result.balanceMinor).toBe('105000');
    });

    it('should reject non-admin top-up attempts', async () => {
      await expect(
        service.topup('user-1', dto as any, ['student']),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if user wallet not found', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.topup('user-1', dto as any, ['campus_admin']),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if treasury has insufficient balance', async () => {
      const userWallet = { ...senderWallet, userId: 'user-1' };
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(userWallet);
      (prisma.wallet.findFirst as jest.Mock).mockResolvedValue({
        ...treasuryWallet,
        balanceMinor: BigInt(1000),
      });

      await expect(
        service.topup('user-1', { ...dto, amountMinor: '5000' } as any, [
          'campus_admin',
        ]),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('verifyAndTopup', () => {
    const originalMode = process.env.PAYMENT_GATEWAY_MODE;

    beforeEach(() => {
      process.env.PAYMENT_GATEWAY_MODE = 'simulation';
    });

    afterAll(() => {
      if (originalMode === undefined) {
        delete process.env.PAYMENT_GATEWAY_MODE;
      } else {
        process.env.PAYMENT_GATEWAY_MODE = originalMode;
      }
    });

    it('should credit student wallet in simulation mode', async () => {
      (prisma.walletTransaction.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.walletTransaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-topup-1',
        referenceNumber: 'TOPUP-SIM-1234',
        completedAt: new Date(),
      });
      (prisma.ledgerEntry.create as jest.Mock).mockResolvedValue({ id: 'le-1' });

      const result = await service.verifyAndTopup('user-1', {
        provider: 'dashen',
        reference: 'FT26345ABC',
        amountMinor: '25000',
      });

      expect(result.success).toBe(true);
      expect(result.balanceMinor).toBe('125000');
      expect(result.referenceNumber).toBe('TOPUP-SIM-1234');
      expect(prisma.walletTransaction.findUnique).toHaveBeenCalledWith({
        where: { idempotencyKey: 'topup:dashen:FT26345ABC' },
      });
      expect(prisma.walletTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            category: 'topup_bank',
            state: 'succeeded',
            idempotencyKey: 'topup:dashen:FT26345ABC',
            amountMinor: BigInt(25000),
          }),
        }),
      );
      expect(prisma.ledgerEntry.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            walletId: senderWallet.id,
            entryType: 'credit',
            amountMinor: BigInt(25000),
            balanceAfter: BigInt(125000),
          }),
        }),
      );
    });

    it('should reject duplicate payment reference', async () => {
      (prisma.walletTransaction.findUnique as jest.Mock).mockResolvedValue({
        id: 'existing-tx',
        idempotencyKey: 'topup:cbe:FT999999',
      });

      await expect(
        service.verifyAndTopup('user-1', {
          provider: 'cbe',
          reference: 'FT999999',
          amountMinor: '10000',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('payOrderFromWallet', () => {
    const order = {
      id: 'order-1',
      campusId: 'campus-1',
      customerId: 'user-1',
      businessId: 'biz-1',
      paymentStatus: 'unpaid',
      currency: 'ETB',
      subtotalMinor: BigInt(10000),
      feeMinor: BigInt(100),
      merchantFeeMinor: BigInt(100),
      totalMinor: BigInt(10100),
      business: {
        id: 'biz-1',
        ownerId: 'merchant-owner-1',
      },
    };

    const merchantWallet = {
      id: 'wallet-merchant',
      campusId: 'campus-1',
      businessId: 'biz-1',
      userId: 'merchant-owner-1',
      walletType: 'merchant',
      currency: 'ETB',
      balanceMinor: BigInt(5000),
      status: 'active',
      version: 1,
    };

    const systemFeeWallet = {
      id: 'wallet-fee',
      campusId: 'campus-1',
      walletType: 'system_fee',
      currency: 'ETB',
      balanceMinor: BigInt(200),
      status: 'active',
      version: 1,
    };

    it('should atomically debit student, credit merchant and system_fee, and mark order paid', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(order);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.wallet.findFirst as jest.Mock)
        .mockResolvedValueOnce(merchantWallet)
        .mockResolvedValueOnce(systemFeeWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.wallet.update as jest.Mock).mockResolvedValue({});
      (prisma.walletTransaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-pay-1',
        referenceNumber: 'PAY-1234',
      });
      (prisma.ledgerEntry.create as jest.Mock).mockResolvedValue({ id: 'le-x' });
      (prisma.order.update as jest.Mock).mockResolvedValue({ ...order, paymentStatus: 'paid' });
      (prisma.payment.create as jest.Mock).mockResolvedValue({ id: 'pay-1' });

      const result = await service.payOrderFromWallet('user-1', 'order-1');

      expect(result.success).toBe(true);
      expect(result.orderId).toBe('order-1');
      expect(result.totalDebitedMinor).toBe('10100');
      expect(result.buyerFeeMinor).toBe('100');
      expect(result.merchantFeeMinor).toBe('100');
      expect(result.newBalanceMinor).toBe('89900');

      // Student debited 10100 (100000 - 10100 = 89900)
      expect(prisma.wallet.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: senderWallet.id,
            balanceMinor: { gte: BigInt(10100) },
          }),
          data: expect.objectContaining({
            balanceMinor: BigInt(89900),
          }),
        }),
      );

      // Merchant credited subtotal - merchantFee (5000 + 9900 = 14900)
      expect(prisma.wallet.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: merchantWallet.id }),
          data: expect.objectContaining({
            balanceMinor: BigInt(14900),
          }),
        }),
      );

      // System fee credited buyerFee + merchantFee (200 + 200 = 400)
      expect(prisma.wallet.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: systemFeeWallet.id }),
          data: expect.objectContaining({
            balanceMinor: BigInt(400),
          }),
        }),
      );

      // 3 ledger entries created
      expect(prisma.ledgerEntry.create).toHaveBeenCalledTimes(3);
      expect(prisma.order.update).toHaveBeenCalledWith({
        where: { id: 'order-1' },
        data: { paymentStatus: 'paid' },
      });
      expect(prisma.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            orderId: 'order-1',
            provider: 'wallet',
            status: 'paid',
            amountMinor: BigInt(10100),
          }),
        }),
      );
    });

    it('should reject insufficient wallet balance', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(order);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        balanceMinor: BigInt(5000),
      });

      await expect(
        service.payOrderFromWallet('user-1', 'order-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
