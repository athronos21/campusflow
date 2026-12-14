import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from '../src/orders/orders.service';
import { WalletService } from '../src/wallet/wallet.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { calculatePurchaseFees, getFeeBps } from '../src/common/utils/fees';

describe('OrdersService', () => {
  let service: OrdersService;
  let prisma: PrismaService;
  let walletService: { refundOrderPaymentInTx: jest.Mock };

  const mockProduct = {
    id: 'prod-1',
    businessId: 'biz-1',
    name: 'Macchiato',
    priceMinor: BigInt(4500),
    stockQuantity: 10,
    isAvailable: true,
    version: 1,
  };

  const mockBusiness = {
    id: 'biz-1',
    ownerId: 'user-1',
    staff: [{ userId: 'user-2', role: 'staff' }],
  };

  beforeEach(async () => {
    const mockPrisma = {
      product: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      order: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };
    walletService = {
      refundOrderPaymentInTx: jest
        .fn()
        .mockResolvedValue({ referenceNumber: 'REFUND-1', refundedMinor: BigInt(9000) }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: WalletService, useValue: walletService },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('createOrder', () => {
    const dto = {
      campusId: 'campus-1',
      businessId: 'biz-1',
      items: [
        { productId: 'prod-1', quantity: 2 },
      ],
    };

    it('should create an order and deduct stock', async () => {
      (prisma.product.findMany as jest.Mock).mockResolvedValue([mockProduct]);
      (prisma.order.create as jest.Mock).mockResolvedValue({
        id: 'order-1',
        customerId: 'user-1',
        businessId: 'biz-1',
        status: OrderStatus.pending,
        subtotalMinor: BigInt(9000),
        feeMinor: BigInt(0),
        totalMinor: BigInt(9000),
        currency: 'ETB',
        items: [{ productId: 'prod-1', quantity: 2, unitPriceMinor: BigInt(4500) }],
        business: { id: 'biz-1', name: 'Test Biz' },
      });
      (prisma.product.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      const result = await service.createOrder('user-1', dto as any);

      expect(result.id).toBe('order-1');
      expect(result.totalMinor).toBe('9000');
      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'prod-1',
          stockQuantity: { gte: 2 },
        },
        data: {
          stockQuantity: { decrement: 2 },
          version: { increment: 1 },
        },
      });
    });

    it('should persist feeMinor, merchantFeeMinor, and totalMinor = subtotalMinor + buyerFeeMinor', async () => {
      const origBuyer = process.env.PURCHASE_BUYER_FEE_BPS;
      const origMerchant = process.env.PURCHASE_MERCHANT_FEE_BPS;
      process.env.PURCHASE_BUYER_FEE_BPS = '150';
      process.env.PURCHASE_MERCHANT_FEE_BPS = '200';

      try {
        (prisma.product.findMany as jest.Mock).mockResolvedValue([mockProduct]);
        (prisma.order.create as jest.Mock).mockResolvedValue({
          id: 'order-1',
          customerId: 'user-1',
          businessId: 'biz-1',
          status: OrderStatus.pending,
          subtotalMinor: BigInt(9000),
          feeMinor: BigInt(135),
          merchantFeeMinor: BigInt(180),
          totalMinor: BigInt(9135),
          currency: 'ETB',
          items: [{ productId: 'prod-1', quantity: 2, unitPriceMinor: BigInt(4500) }],
          business: { id: 'biz-1', name: 'Test Biz' },
        });
        (prisma.product.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

        const result = await service.createOrder('user-1', dto as any);

        expect(prisma.order.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              subtotalMinor: BigInt(9000),
              feeMinor: BigInt(135),
              merchantFeeMinor: BigInt(180),
              totalMinor: BigInt(9135),
            }),
          }),
        );
        expect(result.feeMinor).toBe('135');
        expect(result.totalMinor).toBe('9135');
      } finally {
        if (origBuyer === undefined) delete process.env.PURCHASE_BUYER_FEE_BPS;
        else process.env.PURCHASE_BUYER_FEE_BPS = origBuyer;
        if (origMerchant === undefined) delete process.env.PURCHASE_MERCHANT_FEE_BPS;
        else process.env.PURCHASE_MERCHANT_FEE_BPS = origMerchant;
      }
    });

    it('should throw BadRequestException for insufficient stock', async () => {
      (prisma.product.findMany as jest.Mock).mockResolvedValue([
        { ...mockProduct, stockQuantity: 1 },
      ]);

      await expect(
        service.createOrder('user-1', {
          ...dto,
          items: [{ productId: 'prod-1', quantity: 5 }],
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if product not found or unavailable', async () => {
      (prisma.product.findMany as jest.Mock).mockResolvedValue([]);

      await expect(
        service.createOrder('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateStatus', () => {
    const orderWithBusiness = {
      id: 'order-1',
      status: OrderStatus.pending,
      business: {
        ownerId: 'user-1',
        staff: [],
      },
      items: [],
    };

    it('should allow business owner to update order status (pending -> accepted)', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(orderWithBusiness)
        .mockResolvedValueOnce({ ...orderWithBusiness, status: OrderStatus.accepted });

      const result = await service.updateStatus(
        'order-1',
        { status: OrderStatus.accepted },
        'user-1',
      );

      expect(result.status).toBe(OrderStatus.accepted);
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'order-1', status: OrderStatus.pending },
        data: { status: OrderStatus.accepted },
      });
    });

    it('should allow business staff to update order status', async () => {
      const orderWithStaff = {
        ...orderWithBusiness,
        status: OrderStatus.accepted,
        business: {
          ownerId: 'user-1',
          staff: [{ userId: 'user-2' }],
        },
      };
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(orderWithStaff)
        .mockResolvedValueOnce({ ...orderWithStaff, status: OrderStatus.preparing });

      const result = await service.updateStatus(
        'order-1',
        { status: OrderStatus.preparing },
        'user-2',
        [],
      );

      expect(result.status).toBe(OrderStatus.preparing);
    });

    it('should reject unauthorized user from updating order', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(orderWithBusiness);

      await expect(
        service.updateStatus(
          'order-1',
          { status: OrderStatus.preparing },
          'unauthorized-user',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should validate status transitions', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(orderWithBusiness);

      await expect(
        service.updateStatus(
          'order-1',
          { status: OrderStatus.completed },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should restore stock when order is cancelled', async () => {
      const orderWithItems = {
        ...orderWithBusiness,
        items: [{ productId: 'prod-1', quantity: 2 }],
      };
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(orderWithItems)
        .mockResolvedValueOnce({ ...orderWithItems, status: OrderStatus.cancelled });
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({ ...mockProduct, stockQuantity: 10 });
      (prisma.product.update as jest.Mock).mockResolvedValue({});

      await service.updateStatus(
        'order-1',
        { status: OrderStatus.cancelled },
        'user-1',
      );

      expect(walletService.refundOrderPaymentInTx).not.toHaveBeenCalled();
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: {
          stockQuantity: { increment: 2 },
          version: { increment: 1 },
        },
      });
    });

    it('refunds the customer when a wallet-paid order is cancelled', async () => {
      const paidOrder = {
        ...orderWithBusiness,
        paymentStatus: 'paid',
        items: [{ productId: 'prod-1', quantity: 2 }],
      };
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(paidOrder)
        .mockResolvedValueOnce({
          ...paidOrder,
          status: OrderStatus.cancelled,
          paymentStatus: 'refunded',
        });
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({ ...mockProduct, stockQuantity: 10 });
      (prisma.product.update as jest.Mock).mockResolvedValue({});

      const result = await service.updateStatus(
        'order-1',
        { status: OrderStatus.cancelled },
        'user-1',
      );

      expect(walletService.refundOrderPaymentInTx).toHaveBeenCalledTimes(1);
      expect(prisma.order.update).toHaveBeenCalledWith({
        where: { id: 'order-1' },
        data: { paymentStatus: 'refunded' },
      });
      expect(result.paymentStatus).toBe('refunded');
    });

    it('does NOT restore stock when the transition is rejected (regression)', async () => {
      const completedOrder = {
        ...orderWithBusiness,
        status: OrderStatus.completed,
        items: [{ productId: 'prod-1', quantity: 2 }],
      };
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(completedOrder);

      await expect(
        service.updateStatus('order-1', { status: OrderStatus.cancelled }, 'user-1'),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.product.update).not.toHaveBeenCalled();
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
    });

    it('returns a clean 400 for an order in the rejected terminal status', async () => {
      const rejectedOrder = { ...orderWithBusiness, status: OrderStatus.rejected };
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(rejectedOrder);

      await expect(
        service.updateStatus('order-1', { status: OrderStatus.cancelled }, 'user-1'),
      ).rejects.toThrow(/Cannot transition order from rejected/);
    });
  });

  describe('calculatePurchaseFees', () => {
    const origBuyer = process.env.PURCHASE_BUYER_FEE_BPS;
    const origMerchant = process.env.PURCHASE_MERCHANT_FEE_BPS;

    afterEach(() => {
      if (origBuyer === undefined) delete process.env.PURCHASE_BUYER_FEE_BPS;
      else process.env.PURCHASE_BUYER_FEE_BPS = origBuyer;
      if (origMerchant === undefined) delete process.env.PURCHASE_MERCHANT_FEE_BPS;
      else process.env.PURCHASE_MERCHANT_FEE_BPS = origMerchant;
    });

    it('should calculate buyerFeeMinor, merchantFeeMinor, and totalMinor from env bps', () => {
      process.env.PURCHASE_BUYER_FEE_BPS = '150';
      process.env.PURCHASE_MERCHANT_FEE_BPS = '200';

      expect(calculatePurchaseFees(10000n)).toEqual({
        buyerFeeMinor: 150n,
        merchantFeeMinor: 200n,
        totalMinor: 10150n,
      });
    });

    it('should default to 100 bps when env is missing or NaN and clamp to [0, 2500]', () => {
      delete process.env.PURCHASE_BUYER_FEE_BPS;
      expect(getFeeBps('PURCHASE_BUYER_FEE_BPS', 100)).toBe(100);

      process.env.PURCHASE_BUYER_FEE_BPS = 'invalid';
      expect(getFeeBps('PURCHASE_BUYER_FEE_BPS', 100)).toBe(100);

      process.env.PURCHASE_BUYER_FEE_BPS = '-50';
      expect(getFeeBps('PURCHASE_BUYER_FEE_BPS', 100)).toBe(0);

      process.env.PURCHASE_BUYER_FEE_BPS = '5000';
      expect(getFeeBps('PURCHASE_BUYER_FEE_BPS', 100)).toBe(2500);
    });
  });
});
