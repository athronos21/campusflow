import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from '../src/orders/orders.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';

describe('OrdersService', () => {
  let service: OrdersService;
  let prisma: PrismaService;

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
        update: jest.fn(),
      },
      order: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: mockPrisma },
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
      (prisma.product.update as jest.Mock).mockResolvedValue({});

      const result = await service.createOrder('user-1', dto as any);

      expect(result.id).toBe('order-1');
      expect(result.totalMinor).toBe('9000');
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: {
          stockQuantity: { decrement: 2 },
          version: { increment: 1 },
        },
      });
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
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(orderWithBusiness);
      (prisma.order.update as jest.Mock).mockResolvedValue({
        ...orderWithBusiness,
        status: OrderStatus.accepted,
      });

      const result = await service.updateStatus(
        'order-1',
        { status: OrderStatus.accepted },
        'user-1',
      );

      expect(result.status).toBe(OrderStatus.accepted);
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
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(orderWithStaff);
      (prisma.order.update as jest.Mock).mockResolvedValue({
        ...orderWithStaff,
        status: OrderStatus.preparing,
      });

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
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(orderWithItems);
      (prisma.order.update as jest.Mock).mockResolvedValue({
        ...orderWithItems,
        status: OrderStatus.cancelled,
      });
      (prisma.product.update as jest.Mock).mockResolvedValue({});

      await service.updateStatus(
        'order-1',
        { status: OrderStatus.cancelled },
        'user-1',
      );

      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: {
          stockQuantity: { increment: 2 },
          version: { increment: 1 },
        },
      });
    });
  });
});
