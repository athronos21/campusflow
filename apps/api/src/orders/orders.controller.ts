import { Controller, Get, Post, Patch, Body, Param, UseGuards, Sse, Query, MessageEvent, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { CreateOrderDto, UpdateOrderStatusDto } from '@campusflow/contracts';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { Observable } from 'rxjs';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Sse('stream')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Server-Sent Events (SSE) live order stream (authenticated)' })
  orderStream(
    @CurrentUser() user: AuthenticatedUser,
    @Query('businessId') businessId?: string,
    @Query('customerId') customerId?: string,
  ): Observable<MessageEvent> {
    // SECURITY: Only allow subscribing to own orders or own business orders
    if (customerId && customerId !== user.id) {
      throw new BadRequestException('Can only subscribe to your own orders');
    }
    // Business authorization is enforced in the service
    return this.ordersService.getOrderStream(businessId, customerId || user.id, user.id, user.roles);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Place a food or product order (server computes snapshot totals)' })
  async createOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.createOrder(user.id, dto);
  }

  @Get('my-orders')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List customer orders with live status' })
  async getMyOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Query() pagination: any,
  ) {
    return this.ordersService.findUserOrders(user.id, pagination);
  }

  @Get('business/:businessId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List incoming orders for a merchant business' })
  async getBusinessOrders(
    @Param('businessId') businessId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() pagination: any,
  ) {
    return this.ordersService.findBusinessOrders(businessId, user.id, user.roles, pagination);
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Update order lifecycle status (Merchant or Staff)' })
  async updateStatus(
    @Param('id') orderId: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.updateStatus(orderId, dto, user.id, user.roles);
  }
}
