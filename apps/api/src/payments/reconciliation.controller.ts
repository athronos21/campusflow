import { Controller, ForbiddenException, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ReconciliationService } from './reconciliation.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';

@ApiTags('Payments')
@Controller('payments/reconciliation')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ReconciliationController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Get('daily')
  @ApiOperation({ summary: 'Generate daily payment reconciliation report (admin only)' })
  async getDailyReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date?: string,
  ) {
    // Only admins can access reconciliation
    if (!user.roles.includes('campus_admin')) {
      throw new ForbiddenException('Not authorized: admin access required');
    }
    return this.reconciliationService.generateDailyReport(date);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get reconciliation summary for N days (admin only)' })
  async getSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('days') days?: string,
  ) {
    if (!user.roles.includes('campus_admin')) {
      throw new ForbiddenException('Not authorized: admin access required');
    }
    return this.reconciliationService.getReconciliationSummary(parseInt(days) || 7);
  }
}
