import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto, UpdateOrderStatusDto } from '@campusflow/contracts';
import { OrderStatus } from '@prisma/client';
import { Subject, Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { serializeBigInt } from '../common/utils/bigint';
import { calculatePurchaseFees } from '../common/utils/fees';
import { PaginationDto, createPaginationResponse } from '../common/dto/pagination.dto';
import { WalletService } from '../wallet/wallet.service';
import { writeAudit } from '../common/audit/audit';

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
  ) {}

  getOrderStream(scope: { businessId?: string; customerId?: string }): Observable<any> {
    return this.orderEvents$.asObservable().pipe(
      filter((e) => {
        // Callers pass exactly one authorized scope (the controller verifies
        // business ownership before subscribing). Previously the businessId
        // branch returned true for every event, and the controller always set
        // customerId to the requester — so merchants received nothing.
        if (scope.businessId) return e.order.businessId === scope.businessId;
        if (scope.customerId) return e.order.customerId === scope.customerId;
        return false;
      }),
      map((e) => ({
        data: e,
      })),
    );
  }

  /**
   * Throws unless the user owns the business, is staff, or is a campus admin.
   * Reused by business order listing and the SSE subscription.
   */
  async assertBusinessAccess(businessId: string, requestingUserId: string, userRoles: string[] = []) {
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

    return business;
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

      // Defense in depth: the Zod schema enforces this, but never trust that
      // a controller pipe ran. A negative quantity would invert the stock
      // decrement below and produce a negative order total.
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new BadRequestException('Item quantity must be a whole number of at least 1');
      }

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

    if (subtotalMinor < BigInt(0)) {
      throw new BadRequestException('Order subtotal cannot be negative');
    }

    const { buyerFeeMinor, merchantFeeMinor, totalMinor } =
      calculatePurchaseFees(subtotalMinor);

    // 3. Create order transactionally with stock deduction
    const order = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          campusId: dto.campusId,
          customerId,
          businessId: dto.businessId,
          status: OrderStatus.pending,
          subtotalMinor,
          feeMinor: buyerFeeMinor,
          merchantFeeMinor,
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

      // Decrement stock atomically. The conditional UPDATE is what actually
      // prevents overselling: two concurrent orders can both pass the check
      // above, but only one can satisfy `stock_quantity >= quantity`.
      for (const item of orderItemsData) {
        const product = products.find((p) => p.id === item.productId)!;
        if (product.stockQuantity === null) {
          // Unlimited stock (null) has nothing to decrement.
          continue;
        }
        const decremented = await tx.product.updateMany({
          where: {
            id: item.productId,
            stockQuantity: { gte: item.quantity },
          },
          data: {
            stockQuantity: { decrement: item.quantity },
            version: { increment: 1 },
          },
        });
        if (decremented.count === 0) {
          throw new BadRequestException(
            `Insufficient stock for ${product.name} (a concurrent order took the remaining units)`,
          );
        }
      }

      return order;
    });

    const formattedOrder = formatOrder(order);

    await writeAudit(this.prisma, {
      actorId: customerId,
      campusId: dto.campusId,
      action: 'order.create',
      entityType: 'Order',
      entityId: order.id,
    });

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
    await this.assertBusinessAccess(businessId, requestingUserId, userRoles);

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

    // Validate the transition BEFORE any side effect. The previous order of
    // operations restored stock even when the transition was rejected, and
    // crashed with a TypeError for terminal statuses absent from the table.
    const validTransitions: Record<string, string[]> = {
      pending: ['accepted', 'cancelled'],
      accepted: ['preparing', 'cancelled'],
      preparing: ['ready', 'cancelled'],
      ready: ['completed', 'cancelled'],
      cancelled: [],
      completed: [],
      rejected: [],
    };

    const allowedStatuses = validTransitions[order.status];
    if (!allowedStatuses) {
      throw new BadRequestException(`Order in status ${order.status} cannot be updated`);
    }
    if (!allowedStatuses.includes(dto.status as OrderStatus)) {
      throw new BadRequestException(`Cannot transition order from ${order.status} to ${dto.status}`);
    }

    const isCancelling = dto.status === OrderStatus.cancelled;

    // The status change, stock restore and any refund must commit or roll back
    // together. The conditional update guarantees only one concurrent
    // transition wins (otherwise two cancellations could both refund).
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: dto.status as OrderStatus },
      });
      if (claimed.count === 0) {
        throw new BadRequestException('Order status changed concurrently. Please retry.');
      }

      if (isCancelling) {
        if (order.paymentStatus === 'paid') {
          await this.walletService.refundOrderPaymentInTx(tx, order, requestingUserId);
          await tx.order.update({
            where: { id: order.id },
            data: { paymentStatus: 'refunded' },
          });
        }

        for (const item of order.items) {
          if (!item.productId) continue;
          const product = await tx.product.findUnique({ where: { id: item.productId } });
          if (!product || product.stockQuantity === null) continue;
          await tx.product.update({
            where: { id: item.productId },
            data: {
              stockQuantity: { increment: item.quantity },
              version: { increment: 1 },
            },
          });
        }
      }

      return tx.order.findUnique({
        where: { id: order.id },
        include: { items: true },
      });
    });

    await writeAudit(this.prisma, {
      actorId: requestingUserId,
      campusId: order.campusId,
      action: isCancelling ? 'order.cancel' : 'order.status_update',
      entityType: 'Order',
      entityId: order.id,
    });

    const formattedOrder = formatOrder(updatedOrder);

    this.orderEvents$.next({
      type: 'order_updated',
      order: formattedOrder,
    });

    return formattedOrder;
  }

  /**
   * Verify a student's in-person Pickup QR / Code at the merchant counter and mark order completed.
   * Accepts: "CAMPUSFLOW:PICKUP:<orderId>:<businessId>", "ORD-XXXXXXXX", or "<orderId>" / "<8-char prefix>".
   */
  async verifyPickupCode(
    businessId: string,
    rawCode: string,
    requestingUserId: string,
    userRoles: string[] = [],
  ) {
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
      throw new BadRequestException('Not authorized to verify pickups for this business');
    }

    const trimmed = (rawCode || '').trim();
    if (!trimmed) {
      throw new BadRequestException('Pickup code is required');
    }

    let targetIdOrPrefix = trimmed;
    if (trimmed.toUpperCase().startsWith('CAMPUSFLOW:PICKUP:')) {
      const parts = trimmed.split(':');
      targetIdOrPrefix = parts[2] || '';
      if (parts[3] && parts[3] !== businessId) {
        throw new BadRequestException('This pickup pass belongs to a different merchant');
      }
    } else if (trimmed.toUpperCase().startsWith('ORD-')) {
      targetIdOrPrefix = trimmed.slice(4);
    }

    targetIdOrPrefix = targetIdOrPrefix.toLowerCase();
    if (targetIdOrPrefix.length < 6) {
      throw new BadRequestException('Invalid pickup code format');
    }

    const isFullUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      targetIdOrPrefix,
    );

    const candidates = await this.prisma.order.findMany({
      where: {
        businessId,
        ...(isFullUuid ? { id: targetIdOrPrefix } : {}),
      },
      include: {
        items: true,
        customer: { select: { displayName: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: isFullUuid ? 1 : 200,
    });

    const order = isFullUuid
      ? candidates[0]
      : candidates.find((o) => o.id.toLowerCase().startsWith(targetIdOrPrefix));

    if (!order) {
      throw new NotFoundException(`No order matching pickup code '${trimmed}' for this shop`);
    }

    if (order.paymentStatus !== 'paid') {
      throw new BadRequestException('Order is UNPAID. Student must pay from Wallet before pickup.');
    }

    if (order.status === OrderStatus.cancelled || order.status === OrderStatus.rejected) {
      throw new BadRequestException(`Order was ${order.status} and cannot be picked up`);
    }

    if (order.status === OrderStatus.completed) {
      throw new BadRequestException('This pickup pass has already been used (order completed)');
    }

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.completed },
      include: {
        items: true,
        customer: { select: { displayName: true, email: true, phone: true } },
      },
    });

    const formatted = formatOrder(updated);
    this.orderEvents$.next({ type: 'order_updated', order: formatted });

    await writeAudit(this.prisma, {
      actorId: requestingUserId,
      campusId: order.campusId,
      action: 'order.pickup_verified',
      entityType: 'Order',
      entityId: order.id,
    });

    return {
      verified: true,
      order: formatted,
    };
  }
}
