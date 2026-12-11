import { Controller, Post, Get, Body, Param, UseGuards, Request, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import { InitializePaymentDto, PaymentWebhookDto } from './dto/payments.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { RateLimit } from '../common/decorators/rate-limit.decorator';

@ApiTags('Payments & Transactions')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('initialize')
  @UseGuards(JwtAuthGuard)
  @RateLimit({ max: 10, windowSeconds: 60, keyGenerator: 'ip+user' })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Initialize a payment (Telebirr, CBE Birr, Cash)' })
  initializePayment(@Request() req: any, @Body() dto: InitializePaymentDto) {
    return this.paymentsService.initializePayment(req.user.id, dto);
  }

  @Post('verify/:reference')
  @UseGuards(JwtAuthGuard)
  @RateLimit({ max: 30, windowSeconds: 60, keyGenerator: 'ip+user' })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Query payment status (verification requires webhook)' })
  verifyPayment(@Request() req: any, @Param('reference') reference: string) {
    return this.paymentsService.verifyPayment(reference, req.user.id);
  }

  @Post('webhook')
  @RateLimit({ max: 100, windowSeconds: 60, keyGenerator: 'ip' })
  @ApiOperation({ summary: 'Payment gateway webhook callback (Telebirr / Chapa)' })
  handleWebhook(@Body() dto: PaymentWebhookDto) {
    return this.paymentsService.handleWebhook(dto);
  }

  @Get('order/:orderId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get payments for an order' })
  getPaymentByOrder(@Param('orderId') orderId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.paymentsService.getPaymentByOrder(orderId, user.id, user.roles);
  }

  @Get('reservation/:reservationId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get payments for a transport ticket' })
  getPaymentByReservation(@Param('reservationId') reservationId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.paymentsService.getPaymentByReservation(reservationId, user.id, user.roles);
  }
}
