import { Controller, Get, Post, Patch, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from './bookings.service';
import { CreateBookingDto, CreateBookingSchema, UpdateBookingStatusDto, UpdateBookingStatusSchema } from '@campusflow/contracts';
import { BookingStatus } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';

@ApiTags('Bookings & Appointments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @ApiOperation({ summary: 'Request a campus service appointment' })
  async createBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateBookingSchema)) dto: CreateBookingDto,
  ) {
    return this.bookingsService.createBooking(user.id, dto);
  }

  @Get('my-bookings')
  @ApiOperation({ summary: 'List customer booked appointments' })
  async getMyBookings(@CurrentUser() user: AuthenticatedUser) {
    return this.bookingsService.findUserBookings(user.id);
  }

  @Patch(':id/cancel')
  @ApiOperation({ summary: 'Cancel a booked appointment' })
  async cancelBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.bookingsService.cancelBooking(user.id, id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update appointment status (merchant / provider)' })
  async updateStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateBookingStatusSchema)) dto: UpdateBookingStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.bookingsService.updateBookingStatus(id, dto.status as BookingStatus, user.id, user.roles);
  }
}
