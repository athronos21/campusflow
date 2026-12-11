import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from '../src/payments/payments.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: PrismaService;

  const mockOrder = {
    id: 'order-1',
    customerId: 'user-1',
    businessId: 'biz-1',
    totalMinor: BigInt(10000),
    currency: 'ETB',
    paymentStatus: 'unpaid',
    status: 'pending',
  };

  const mockReservation = {
    id: 'reservation-1',
    passengerId: 'user-1',
    amountMinor: BigInt(5000),
    currency: 'ETB',
    paymentStatus: 'unpaid',
    status: 'reserved',
    qrCode: 'QR-123',
  };

  beforeEach(async () => {
    const mockPrisma = {
      order: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      ticketReservation: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      payment: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      notification: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('initializePayment', () => {
    it('should initialize a payment for an order', async () => {
      process.env.PAYMENT_GATEWAY_MODE = 'simulation';
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(mockOrder);
      (prisma.payment.create as jest.Mock).mockResolvedValue({
        id: 'payment-1',
        orderId: 'order-1',
        reservationId: null,
        provider: 'telebirr',
        providerReference: 'TB-HU-123',
        amountMinor: BigInt(10000),
        currency: 'ETB',
        status: 'pending',
      });

      const result = await service.initializePayment('user-1', {
        orderId: 'order-1',
        provider: 'telebirr',
      });

      expect(result.paymentId).toBe('payment-1');
      expect(result.provider).toBe('telebirr');
      expect(result.status).toBe('pending');
      expect(result.amountInBirr).toBe('100.00');
      expect(result.ussdDial).toContain('*127*1*');
    });

    it('should throw BadRequestException if order not found', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.initializePayment('user-1', {
          orderId: 'missing-order',
          provider: 'telebirr',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if user is not the order owner', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...mockOrder,
        customerId: 'other-user',
      });

      await expect(
        service.initializePayment('user-1', {
          orderId: 'order-1',
          provider: 'telebirr',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if order already paid', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...mockOrder,
        paymentStatus: 'paid',
      });

      await expect(
        service.initializePayment('user-1', {
          orderId: 'order-1',
          provider: 'telebirr',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should initialize a payment for a reservation', async () => {
      process.env.PAYMENT_GATEWAY_MODE = 'simulation';
      (prisma.ticketReservation.findUnique as jest.Mock).mockResolvedValue(
        mockReservation,
      );
      (prisma.payment.create as jest.Mock).mockResolvedValue({
        id: 'payment-2',
        orderId: null,
        reservationId: 'reservation-1',
        provider: 'cbe_birr',
        providerReference: 'CBE-HU-123',
        amountMinor: BigInt(5000),
        currency: 'ETB',
        status: 'pending',
      });

      const result = await service.initializePayment('user-1', {
        reservationId: 'reservation-1',
        provider: 'cbe_birr',
      });

      expect(result.provider).toBe('cbe_birr');
      expect(result.ussdDial).toBe('*847#');
    });

    it('should throw BadRequestException if neither orderId nor reservationId provided', async () => {
      await expect(
        service.initializePayment('user-1', {
          provider: 'telebirr',
        } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('verifyPayment', () => {
    it('should return payment details for a valid reference', async () => {
      const payment = {
        id: 'payment-1',
        providerReference: 'TB-HU-123',
        status: 'paid',
        amountMinor: BigInt(10000),
        order: { customerId: 'user-1' },
        reservation: null,
      };

      (prisma.payment.findFirst as jest.Mock).mockResolvedValue(payment);

      const result = await service.verifyPayment('TB-HU-123', 'user-1');

      expect(result.success).toBe(true);
      expect(result.payment.providerReference).toBe('TB-HU-123');
    });

    it('should throw NotFoundException if payment not found', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.verifyPayment('missing-ref', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw UnauthorizedException if user is not the owner', async () => {
      const payment = {
        id: 'payment-1',
        providerReference: 'TB-HU-123',
        status: 'pending',
        amountMinor: BigInt(10000),
        order: { customerId: 'other-user' },
        reservation: null,
      };

      (prisma.payment.findFirst as jest.Mock).mockResolvedValue(payment);

      await expect(
        service.verifyPayment('TB-HU-123', 'user-1'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('handleWebhook', () => {
    it('should process a successful webhook for an order', async () => {
      process.env.PAYMENT_GATEWAY_MODE = 'simulation';

      const payment = {
        id: 'payment-1',
        provider: 'telebirr',
        providerReference: 'TB-HU-123',
        orderId: 'order-1',
        reservationId: null,
        amountMinor: BigInt(10000),
        status: 'pending',
        order: { customerId: 'user-1' },
        reservation: null,
      };

      (prisma.payment.findFirst as jest.Mock).mockResolvedValue(payment);
      (prisma.payment.update as jest.Mock).mockResolvedValue({
        ...payment,
        status: 'paid',
      });
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(payment.order);
      (prisma.order.update as jest.Mock).mockResolvedValue({});
      (prisma.notification.create as jest.Mock).mockResolvedValue({});

      const result = await service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-HU-123',
        status: 'succeeded',
        orderId: 'order-1',
      } as any);

      expect(result.success).toBe(true);
      expect(prisma.order.update).toHaveBeenCalledWith({
        where: { id: 'order-1' },
        data: { paymentStatus: 'paid' },
      });
    });

    it('should return existing payment for idempotent webhook', async () => {
      process.env.PAYMENT_GATEWAY_MODE = 'simulation';

      const payment = {
        id: 'payment-1',
        provider: 'telebirr',
        providerReference: 'TB-HU-123',
        orderId: 'order-1',
        reservationId: null,
        amountMinor: BigInt(10000),
        status: 'paid',
        order: { customerId: 'user-1' },
        reservation: null,
      };

      (prisma.payment.findFirst as jest.Mock).mockResolvedValue(payment);

      const result = await service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-HU-123',
        status: 'succeeded',
        orderId: 'order-1',
      } as any);

      expect(result.success).toBe(true);
      expect(result.message).toBe('Payment already processed');
    });
  });
});
