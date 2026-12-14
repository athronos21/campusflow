import { Controller, Get, Post, Patch, Body, Param, UseGuards, Sse, Query, MessageEvent, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { WalletService } from '../wallet/wallet.service';
import { CreateOrderDto, CreateOrderSchema, UpdateOrderStatusDto, UpdateOrderStatusSchema } from '@campusflow/contracts';
import { z } from 'zod';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PaginationDto } from '../common/dto/pagination.dto';
import { assertCampusAccess } from '../common/authz/campus-access';
import { Observable } from 'rxjs';

const VerifyPickupBodySchema = z.object({
  businessId: z.string().uuid('Valid business ID required'),
  code: z.string().trim().min(6, 'Pickup code is too short').max(200),
});

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly walletService: WalletService,
  ) {}

  @Sse('stream')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Server-Sent Events (SSE) live order stream (authenticated)' })
  async orderStream(
    @CurrentUser() user: AuthenticatedUser,
    @Query('businessId') businessId?: string,
    @Query('customerId') customerId?: string,
  ): Promise<Observable<MessageEvent>> {
    if (businessId && customerId) {
      throw new BadRequestException('Subscribe with either businessId or customerId, not both');
    }
    if (customerId && customerId !== user.id) {
      throw new BadRequestException('Can only subscribe to your own orders');
    }
    if (businessId) {
      // Authorize up front: the stream itself only filters by businessId.
      await this.ordersService.assertBusinessAccess(businessId, user.id, user.roles);
      return this.ordersService.getOrderStream({ businessId });
    }
    return this.ordersService.getOrderStream({ customerId: user.id });
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Place a food or product order (server computes snapshot totals)' })
  async createOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateOrderSchema)) dto: CreateOrderDto,
  ) {
    assertCampusAccess(user, dto.campusId);
    return this.ordersService.createOrder(user.id, dto);
  }

  @Get('my-orders')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List customer orders with live status' })
  async getMyOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Query() pagination: PaginationDto,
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
    @Query() pagination: PaginationDto,
  ) {
    return this.ordersService.findBusinessOrders(businessId, user.id, user.roles, pagination);
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Update order lifecycle status (Merchant or Staff)' })
  async updateStatus(
    @Param('id') orderId: string,
    @Body(new ZodValidationPipe(UpdateOrderStatusSchema)) dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.updateStatus(orderId, dto, user.id, user.roles);
  }

  @Post(':id/pay-wallet')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Pay for an order atomically from the customer wallet' })
  async payFromWallet(
    @Param('id') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.walletService.payOrderFromWallet(user.id, orderId);
  }

  @Post('verify-pickup')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Verify in-person customer pickup code and complete order handover' })
  async verifyPickup(
    @Body(new ZodValidationPipe(VerifyPickupBodySchema)) body: { businessId: string; code: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.verifyPickupCode(
      body.businessId,
      body.code,
      user.id,
      user.roles,
    );
  }
}
