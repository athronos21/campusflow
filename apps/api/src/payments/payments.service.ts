import { Injectable, NotFoundException, BadRequestException, UnauthorizedException, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InitializePaymentDto, PaymentWebhookDto } from './dto/payments.dto';
import { randomBytes } from 'crypto';
import { generateTelebirrSignature, verifyTelebirrSignature, verifyCbeBirrSignature } from './gateway-crypto';
import { VerifyEtService } from './verify-et.service';
import { writeAudit } from '../common/audit/audit';
import {
  TelebirrH5Provider,
  missingTelebirrConfig,
  readTelebirrConfig,
} from './providers/telebirr-h5.provider';

/**
 * Gateway secrets must never silently fall back to the public development
 * values in production. Startup (main.ts) also validates these, but this
 * guards any code path that runs before a full bootstrap.
 */
export function gatewaySecret(name: string, devFallback: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${name} must be configured in production (refusing to use the development default)`);
  }
  return devFallback;
}

@Injectable()
export class PaymentsService {
  private readonly verifyEt: VerifyEtService;

  constructor(private prisma: PrismaService) {
    this.verifyEt = new VerifyEtService();
  }

  async initializePayment(userId: string, dto: InitializePaymentDto) {
    if (!dto.orderId && !dto.reservationId) {
      throw new BadRequestException('Either orderId or reservationId must be provided');
    }

    // Idempotency check - skip for now (needs schema update)
    // TODO: Add idempotencyKey to Payment model and DTO

    let amountMinor: bigint;
    let currency = 'ETB';

    if (dto.orderId) {
      const order = await this.prisma.order.findUnique({
        where: { id: dto.orderId },
      });
      if (!order) throw new NotFoundException('Order not found');
      if (order.customerId !== userId) throw new BadRequestException('Not authorized for this order');
      if (order.paymentStatus === 'paid') throw new BadRequestException('Order is already paid');
      amountMinor = order.totalMinor;
      currency = order.currency;
    } else {
      const reservation = await this.prisma.ticketReservation.findUnique({
        where: { id: dto.reservationId },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');
      if (reservation.passengerId !== userId) throw new BadRequestException('Not authorized for this reservation');
      if (reservation.paymentStatus === 'paid') throw new BadRequestException('Reservation is already paid');
      amountMinor = reservation.amountMinor;
      currency = reservation.currency;
    }

    const providerRef = `${dto.provider.toUpperCase().slice(0, 3)}-HU-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`;

    // Create payment record
    const payment = await this.prisma.payment.create({
      data: {
        orderId: dto.orderId,
        reservationId: dto.reservationId,
        provider: dto.provider,
        providerReference: providerRef,
        amountMinor,
        currency,
        status: 'pending',
      },
    });

    const amountInBirr = (Number(amountMinor) / 100).toFixed(2);

    const gatewayMode = process.env.PAYMENT_GATEWAY_MODE || 'simulation';
    const telebirrAppId = process.env.TELEBIRR_APP_ID || 'CAMPUSFLOW_HU_SANDBOX';
    const telebirrAppKey = gatewaySecret('TELEBIRR_APP_KEY', 'hu_telebirr_dev_secret_key_2026');
    const telebirrShortCode = process.env.TELEBIRR_SHORT_CODE || '251911223344';

    let instructions = '';
    let ussdDial = '';
    let qrData = '';
    let checkoutUrl = '';
    let signature = '';
    let checkoutParams: Record<string, string> | undefined;

    if (dto.provider === 'telebirr') {
      if (gatewayMode === 'live') {
        // Real H5 checkout: sign the pre-order parameters with the merchant
        // private key. The client submits them to the provider endpoint.
        const telebirr = new TelebirrH5Provider();
        if (!telebirr.isConfigured()) {
          throw new InternalServerErrorException(
            `Telebirr live payments are not configured. Missing: ${missingTelebirrConfig(
              readTelebirrConfig(),
            ).join(', ')}`,
          );
        }
        const checkout = telebirr.buildCheckout({
          outTradeNo: providerRef,
          totalAmount: amountInBirr,
          subject: `CampusFlow ${dto.orderId ? 'order' : 'ticket'} ${dto.orderId ?? dto.reservationId ?? ''}`.trim(),
        });
        signature = checkout.signature;
        checkoutUrl = checkout.submissionUrl;
        checkoutParams = checkout.params;
        instructions = `Complete the Telebirr payment to confirm this transaction. Ref: ${providerRef}`;
      } else {
        const payloadToSign = {
          appId: telebirrAppId,
          shortCode: telebirrShortCode,
          outTradeNo: providerRef,
          totalAmount: amountInBirr,
          nonce: randomBytes(8).toString('hex'),
          timestamp: Date.now().toString(),
        };
        signature = generateTelebirrSignature(payloadToSign, telebirrAppKey);

        ussdDial = `*127*1*${telebirrShortCode}*${amountInBirr}#`;
        qrData = `telebirr://pay?to=${telebirrShortCode}&amount=${amountInBirr}&ref=${providerRef}&sign=${signature}`;
        checkoutUrl = `https://sandbox.telebirr.et/pay?outTradeNo=${providerRef}&sign=${signature}`;
        instructions = `Dial ${ussdDial} on your Ethio Telecom phone, scan QR with Telebirr App, or pay directly via link. Ref: ${providerRef}`;
      }
    } else if (dto.provider === 'cbe_birr') {
      const cbeShortCode = process.env.CBE_BIRR_SHORT_CODE || '882194';
      ussdDial = `*847#`;
      qrData = `cbebirr://pay?shortcode=${cbeShortCode}&amount=${amountInBirr}&ref=${providerRef}`;
      instructions = `Dial *847# or open CBE Birr App. Choose Pay Merchant / Bill (Short code: ${cbeShortCode}) and enter Ref: ${providerRef}`;
    } else {
      instructions = 'Pay in cash directly at pickup counter or campus departure terminal upon ticket verification.';
    }

    return {
      paymentId: payment.id,
      provider: payment.provider,
      providerReference: providerRef,
      amountMinor: amountMinor.toString(),
      amountInBirr,
      currency,
      status: payment.status,
      ussdDial,
      qrData,
      checkoutUrl,
      ...(checkoutParams ? { checkoutParams } : {}),
      signature,
      gatewayMode,
      instructions,
    };
  }

  async verifyPayment(reference: string, requestingUserId?: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { providerReference: reference },
      include: {
        order: true,
        reservation: true,
      },
    });

    if (!payment) {
      throw new NotFoundException(`Payment reference ${reference} not found`);
    }

    // Ownership check: only payment owner or admin can verify
    if (requestingUserId) {
      const userId = payment.order?.customerId || payment.reservation?.passengerId;
      if (userId !== requestingUserId) {
        // TODO: Add admin role check once roles are properly enforced
        throw new UnauthorizedException('Not authorized to verify this payment');
      }
    }

    if (payment.status === 'paid') {
      return {
        success: true,
        message: 'Payment already verified',
        payment: { ...payment, amountMinor: payment.amountMinor.toString() },
      };
    }

    // SECURITY: verifyPayment should NOT mark payment as paid without provider confirmation
    // This endpoint is now read-only for querying status only
    // Payment verification must come via verified webhook
    throw new BadRequestException('Payment verification requires provider confirmation via webhook');
  }

  async handleWebhook(dto: PaymentWebhookDto) {
    const gatewayMode = process.env.PAYMENT_GATEWAY_MODE || 'simulation';
    const telebirrAppKey = gatewaySecret('TELEBIRR_APP_KEY', 'hu_telebirr_dev_secret_key_2026');
    const cbeSecret = gatewaySecret('CBE_BIRR_API_KEY', 'hu_cbe_dev_secret_key_2026');

    // SECURITY: signature verification is mandatory in every non-simulation
    // mode (sandbox included). Only local simulation may skip it.
    if (!dto.signature && gatewayMode !== 'simulation') {
      throw new UnauthorizedException('Webhook signature is required');
    }

    if (gatewayMode === 'live') {
      // Live Telebirr callbacks are signed with RSA-SHA256 by Ethio Telecom.
      // Verification MUST run over the exact provider payload; a re-constructed
      // subset cannot be trusted.
      if (dto.provider !== 'telebirr') {
        throw new BadRequestException('Live webhooks are only implemented for Telebirr');
      }
      if (!dto.payload) {
        throw new UnauthorizedException(
          'Live webhook must include the raw provider payload for signature verification',
        );
      }
      const telebirr = new TelebirrH5Provider();
      if (!telebirr.verifyCallback(dto.payload, dto.signature)) {
        throw new UnauthorizedException('Invalid Telebirr webhook signature');
      }

      // Take the reference and status from the SIGNED payload, never from the
      // surrounding request: otherwise a valid signature for one payment could
      // be replayed to mark a different one as paid.
      const verified = telebirr.extractCallback(dto.payload);
      if (!verified) {
        throw new UnauthorizedException('Unrecognised Telebirr callback payload');
      }
      if (verified.providerReference !== dto.providerReference) {
        throw new UnauthorizedException('Webhook reference does not match the signed payload');
      }
      if (verified.status !== dto.status) {
        throw new UnauthorizedException('Webhook status does not match the signed payload');
      }
    } else if (dto.signature) {
      if (dto.provider === 'telebirr') {
        const isValid = verifyTelebirrSignature(
          {
            provider: dto.provider,
            providerReference: dto.providerReference,
            status: dto.status,
            orderId: dto.orderId,
            reservationId: dto.reservationId,
          },
          dto.signature,
          telebirrAppKey,
        );
        if (!isValid && gatewayMode !== 'simulation') {
          throw new UnauthorizedException('Invalid Telebirr webhook signature');
        }
      } else if (dto.provider === 'cbe_birr') {
        const payloadString = `${dto.provider}:${dto.providerReference}:${dto.status}`;
        const isValid = verifyCbeBirrSignature(payloadString, dto.signature, cbeSecret);
        if (!isValid && gatewayMode !== 'simulation') {
          throw new UnauthorizedException('Invalid CBE Birr webhook signature');
        }
      }
    }

    const payment = await this.prisma.payment.findFirst({
      where: {
        provider: dto.provider,
        providerReference: dto.providerReference,
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment transaction not found for webhook');
    }

    // Idempotency: if payment already succeeded, return existing payment
    if (payment.status === 'paid' && dto.status === 'succeeded') {
      return {
        success: true,
        message: 'Payment already processed',
        payment: { ...payment, amountMinor: payment.amountMinor.toString() },
      };
    }

    if (dto.status === 'succeeded') {
      // SECURITY: Independent third-party verification via Verify.ET
      // In simulation mode, skip Verify.ET (no real data to verify against)
      // In sandbox/live mode, Verify.ET confirmation is required before marking paid
      if (gatewayMode !== 'simulation') {
        try {
          const verifyEtResult = await this.verifyEt.verifyPayment(
            dto.provider,
            dto.providerReference,
            payment.amountMinor,
          );

          // Cross-check the amount returned by Verify.ET against our expected amount
          const amountCheck = this.verifyEt.crossCheckAmount(
            verifyEtResult,
            payment.amountMinor,
          );

          if (!amountCheck.matched) {
            throw new BadRequestException(
              `Amount mismatch: Verify.ET reports ${amountCheck.verifiedAmountMinor} minor units, expected ${payment.amountMinor}`,
            );
          }

          // Log Verify.ET transaction ID for audit trail
          // Note: order/reservation relations are not included in the findFirst above,
          // so we use nullable fields directly. The audit log is non-blocking.
          this.prisma.auditLog.create({
            data: {
              actorId: undefined,
              campusId: undefined,
              action: 'payment_verified_external',
              entityType: 'Payment',
              entityId: payment.id,
            },
          }).catch(() => {}); // Non-blocking audit log
        } catch (err: any) {
          // If Verify.ET is unreachable in production, fail closed (do not mark as paid)
          if (gatewayMode === 'live') {
            throw new UnauthorizedException(
              `Verify.ET verification failed: ${err?.message ?? 'Unknown error'}`,
            );
          }
          // In sandbox mode, log warning but continue (Verify.ET may not have test data)
          console.warn(
            `[WARN] Verify.ET verification skipped in sandbox mode: ${err?.message ?? 'Unknown error'}`,
          );
        }
      }

      // Process successful payment with provider confirmation
      const updated = await this.prisma.$transaction(async (tx) => {
        // Never mark a cancelled/rejected order as paid: the customer would be
        // charged for goods that cannot be handed over.
        if (payment.orderId) {
          const existingOrder = await tx.order.findUnique({ where: { id: payment.orderId } });
          if (
            existingOrder &&
            (existingOrder.status === 'cancelled' || existingOrder.status === 'rejected')
          ) {
            throw new BadRequestException(
              `Order ${payment.orderId} is ${existingOrder.status} and cannot be marked paid`,
            );
          }
        }

        const updatedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'paid' },
        });

        if (payment.orderId) {
          const order = await tx.order.findUnique({ where: { id: payment.orderId } });
          await tx.order.update({
            where: { id: payment.orderId },
            data: { paymentStatus: 'paid' },
          });

          // Notify customer
          if (order?.customerId) {
            await tx.notification.create({
              data: {
                userId: order.customerId,
                type: 'payment_success',
                title: 'Payment Successful',
                body: `Your payment of ${(Number(payment.amountMinor) / 100).toFixed(2)} ETB via ${payment.provider.toUpperCase()} has been verified!`,
              },
            });
          }
        }

        if (payment.reservationId) {
          const reservation = await tx.ticketReservation.findUnique({ where: { id: payment.reservationId } });
          await tx.ticketReservation.update({
            where: { id: payment.reservationId },
            data: {
              paymentStatus: 'paid',
              status: 'confirmed',
            },
          });

          if (reservation?.passengerId) {
            await tx.notification.create({
              data: {
                userId: reservation.passengerId,
                type: 'ticket_confirmed',
                title: 'Transport Ticket Confirmed',
                body: `Your bus seat has been confirmed! QR Code: ${reservation.qrCode}`,
              },
            });
          }
        }

        return updatedPayment;
      });

      await writeAudit(this.prisma, {
        actorId: null,
        campusId: null,
        action: 'payment.paid',
        entityType: 'Payment',
        entityId: payment.id,
      });

      return {
        success: true,
        message: 'Payment verified and transaction updated successfully',
        payment: {
          ...updated,
          amountMinor: updated.amountMinor.toString(),
        },
      };
    } else {
      const paymentStatus = dto.status === 'failed' ? 'failed' : 'refunded';
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: paymentStatus },
      });

      if (payment.orderId) {
        await this.prisma.order.update({
          where: { id: payment.orderId },
          data: { paymentStatus },
        });
      }

      return { success: true, status: paymentStatus };
    }
  }

  async getPaymentByOrder(orderId: string, requestingUserId: string, userRoles: string[] = []) {
    // SECURITY: Verify user owns the order or is admin
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    const isOwner = order.customerId === requestingUserId;
    const isAdmin = userRoles.includes('campus_admin');
    if (!isOwner && !isAdmin) {
      throw new BadRequestException('Not authorized to view payments for this order');
    }

    const payments = await this.prisma.payment.findMany({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
    });
    return payments.map((p) => ({
      ...p,
      amountMinor: p.amountMinor.toString(),
    }));
  }

  async getPaymentByReservation(reservationId: string, requestingUserId: string, userRoles: string[] = []) {
    // SECURITY: Verify user owns the reservation or is admin
    const reservation = await this.prisma.ticketReservation.findUnique({
      where: { id: reservationId },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    const isOwner = reservation.passengerId === requestingUserId;
    const isAdmin = userRoles.includes('campus_admin');
    if (!isOwner && !isAdmin) {
      throw new BadRequestException('Not authorized to view payments for this reservation');
    }

    const payments = await this.prisma.payment.findMany({
      where: { reservationId },
      orderBy: { createdAt: 'desc' },
    });
    return payments.map((p) => ({
      ...p,
      amountMinor: p.amountMinor.toString(),
    }));
  }
}
