import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from '@campusflow/contracts';
import { BookingStatus } from '@prisma/client';

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  async createBooking(customerId: string, dto: CreateBookingDto) {
    const appointmentTime = new Date(dto.startsAt);
    const now = new Date();

    // Validate booking is in the future
    if (appointmentTime <= now) {
      throw new ForbiddenException('Bookings must be for future appointments');
    }

    // Validate booking is not too far in the future (e.g., max 1 year)
    const maxFutureDate = new Date();
    maxFutureDate.setFullYear(maxFutureDate.getFullYear() + 1);
    if (appointmentTime > maxFutureDate) {
      throw new ForbiddenException('Bookings cannot be more than 1 year in advance');
    }

    return this.prisma.booking.create({
      data: {
        customerId,
        businessId: dto.businessId,
        serviceName: dto.serviceName,
        startsAt: appointmentTime,
        status: BookingStatus.requested,
      },
      include: {
        business: { select: { name: true } },
      },
    });
  }

  async findUserBookings(customerId: string) {
    return this.prisma.booking.findMany({
      where: { customerId },
      include: { business: { select: { name: true } } },
      orderBy: { startsAt: 'asc' },
    });
  }

  async cancelBooking(customerId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
    });

    if (!booking) {
      throw new NotFoundException(`Booking #${bookingId} not found`);
    }

    if (booking.customerId !== customerId) {
      throw new ForbiddenException('You can only cancel your own appointments');
    }

    // Validate booking can be cancelled (not too close to appointment time)
    const now = new Date();
    const hoursUntilAppointment = (booking.startsAt.getTime() - now.getTime()) / (1000 * 60 * 60);
    if (hoursUntilAppointment < 2) {
      throw new ForbiddenException('Cannot cancel appointments less than 2 hours before start time');
    }

    // Validate status transition
    if (booking.status === BookingStatus.cancelled) {
      throw new ForbiddenException('Booking is already cancelled');
    }
    if (booking.status === BookingStatus.completed) {
      throw new ForbiddenException('Cannot cancel completed appointments');
    }

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: { status: BookingStatus.cancelled },
      include: { business: { select: { name: true } } },
    });
  }

  async updateBookingStatus(bookingId: string, status: BookingStatus, requestingUserId: string, userRoles: string[] = []) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { business: { include: { staff: true } } },
    });

    if (!booking) {
      throw new NotFoundException(`Booking #${bookingId} not found`);
    }

    // SECURITY: Verify user owns the business or is staff
    const isOwner = booking.business.ownerId === requestingUserId;
    const isStaff = booking.business.staff.some((s) => s.userId === requestingUserId);
    const isAdmin = userRoles.includes('campus_admin');

    if (!isOwner && !isStaff && !isAdmin) {
      throw new ForbiddenException('Not authorized to update this booking');
    }

    // Validate status transitions
    const validTransitions: Record<BookingStatus, BookingStatus[]> = {
      requested: ['confirmed', 'cancelled', 'rejected'],
      confirmed: ['completed', 'cancelled'],
      cancelled: [],
      completed: [],
      rejected: [],
    };

    const allowedStatuses = validTransitions[booking.status];
    if (!allowedStatuses.includes(status)) {
      throw new ForbiddenException(`Cannot transition booking from ${booking.status} to ${status}`);
    }

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: { status },
      include: { business: { select: { name: true } } },
    });
  }
}
