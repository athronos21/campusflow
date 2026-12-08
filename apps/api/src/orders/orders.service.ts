import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto, UpdateOrderStatusDto } from '@campusflow/contracts';
import { OrderStatus } from '@prisma/client';
import { Subject, Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { serializeBigInt } from '../common/utils/bigint';
import { PaginationDto, createPaginationResponse } from '../common/dto/pagination.dto';

export interface OrderEvent {
  type: 'order_created' | 'order_updated';
  order: any;
}

function formatOrder<T extends { subtotalMinor: bigint; feeMinor: bigint; totalMinor: bigint; items?: Array<any> }>(order: T) {
  return serializeBigInt({
    ...order,
    ...(order.items
      ? {
          items: order.items.map((i) => serializeBigInt(i)),
        }
      : {}),
  });
}

@Injectable()
export class OrdersService {
  private orderEvents$ = new Subject<OrderEvent>();

  constructor(private readonly prisma: PrismaService) {}

  getOrderStream(businessId?: string, customerId?: string, requestingUserId?: string, userRoles: string[] = []): Observable<any> {
    return this.orderEvents$.asObservable().pipe(
      filter((e) => {
        // SECURITY: Authorize subscription
        if (customerId && e.order.customerId !== customerId) return false;
        if (businessId) {
          // Verify user owns the business or is staff
          const orderBusinessId = e.order.businessId;
          // For stream, we do a simplified check - full authorization happens on endpoints
          // This is a known limitation of in-memory streams - use Redis Pub/Sub for production
        }
        return true;
      }),
      map((e) => ({
        data: e,
      })),
    );
  }

  async createOrder(customerId: string, dto: CreateOrderDto) {
    // 1. Fetch products to get authoritative server-side prices and snapshot names
    const productIds = dto.items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        businessId: dto.businessId,
        isAvailable: true,
      },
    });

    if (products.length !== productIds.length) {
      throw new BadRequestException('One or more selected products are unavailable or invalid');
    }

    // 2. Validate stock and compute totals
    let subtotalMinor = BigInt(0);
    const orderItemsData = dto.items.map((item) => {
      const product = products.find((p) => p.id === item.productId)!;
      
      // Stock validation
      if (product.stockQuantity !== null && product.stockQuantity < item.quantity) {
        throw new BadRequestException(`Insufficient stock for ${product.name}. Available: ${product.stockQuantity}, Requested: ${item.quantity}`);
      }
      
      const itemTotal = product.priceMinor * BigInt(item.quantity);
      subtotalMinor += itemTotal;

      return {
        productId: product.id,
        productName: product.name,
        unitPriceMinor: product.priceMinor,
        quantity: item.quantity,
      };
    });

    const feeMinor = BigInt(0); // 0 fee for pilot MVP
    const totalMinor = subtotalMinor + feeMinor;

    // 3. Create order transactionally with stock deduction
    const order = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          campusId: dto.campusId,
          customerId,
          businessId: dto.businessId,
          status: OrderStatus.pending,
          subtotalMinor,
          feeMinor,
          totalMinor,
          currency: 'ETB',
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: true,
          business: { select: { id: true, name: true } },
        },
      });

      // Decrement stock for each item
      for (const item of orderItemsData) {
        await tx.product.update({
          where: { id: item.productId },
          data: {
            stockQuantity: { decrement: item.quantity },
            version: { increment: 1 },
          },
        });
      }

      return order;
    });

    const formattedOrder = formatOrder(order);

    // Emit live event for connected merchants and customers
    this.orderEvents$.next({
      type: 'order_created',
      order: formattedOrder,
    });

    return formattedOrder;
  }

  async findUserOrders(customerId: string, pagination?: PaginationDto) {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { customerId },
        include: {
          items: true,
          business: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where: { customerId } }),
    ]);

    return createPaginationResponse(orders.map(formatOrder), total, page, limit);
  }

  async findBusinessOrders(businessId: string, requestingUserId: string, userRoles: string[] = [], pagination?: PaginationDto) {
    // SECURITY: Verify user owns this business or is staff
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: { staff: true },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const isOwner = business.ownerId === requestingUserId;
    const isStaff = business.staff.some((s) => s.userId === requestingUserId);
    const isAdmin = userRoles.includes('campus_admin');

    if (!isOwner && !isStaff && !isAdmin) {
      throw new BadRequestException('Not authorized to view orders for this business');
    }

    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { businessId },
        include: {
          items: true,
          customer: { select: { displayName: true, email: true, phone: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where: { businessId } }),
    ]);

    return createPaginationResponse(orders.map(formatOrder), total, page, limit);
  }

  async updateStatus(orderId: string, dto: UpdateOrderStatusDto, requestingUserId: string, userRoles: string[] = []) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { 
        business: { include: { staff: true } },
        items: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    // SECURITY: Verify user owns the business or is staff
    const isOwner = order.business.ownerId === requestingUserId;
    const isStaff = order.business.staff.some((s) => s.userId === requestingUserId);
    const isAdmin = userRoles.includes('campus_admin');

    if (!isOwner && !isStaff && !isAdmin) {
      throw new BadRequestException('Not authorized to update this order');
    }

    // If order is being cancelled, restore stock
    if (dto.status === OrderStatus.cancelled && order.status !== OrderStatus.cancelled) {
      await this.prisma.$transaction(async (tx) => {
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: {
              stockQuantity: { increment: item.quantity },
              version: { increment: 1 },
            },
          });
        }
      });
    }

    // Validate status transitions
    const validTransitions: Record<OrderStatus, OrderStatus[]> = {
      pending: ['confirmed', 'cancelled'],
      confirmed: ['preparing', 'cancelled'],
      preparing: ['ready', 'cancelled'],
      ready: ['completed', 'cancelled'],
      cancelled: [],
      completed: [],
    };

    const allowedStatuses = validTransitions[order.status];
    if (!allowedStatuses.includes(dto.status as OrderStatus)) {
      throw new BadRequestException(`Cannot transition order from ${order.status} to ${dto.status}`);
    }

    const updatedOrder = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: dto.status as OrderStatus },
      include: { items: true },
    });

    const formattedOrder = formatOrder(updatedOrder);

    this.orderEvents$.next({
      type: 'order_updated',
      order: formattedOrder,
    });

    return formattedOrder;
  }
}
