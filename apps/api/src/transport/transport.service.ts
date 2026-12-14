import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SearchTripsQueryDto, CreateTicketReservationDto, RegisterDriverDto, CreateDriverTripDto } from './dto/transport.dto';
import { randomBytes } from 'crypto';
import { writeAudit } from '../common/audit/audit';

@Injectable()
export class TransportService {
  constructor(private prisma: PrismaService) {}

  async getRoutes(campusId?: string) {
    return this.prisma.transportRoute.findMany({
      where: {
        isActive: true,
        ...(campusId ? { campusId } : {}),
      },
      include: {
        campus: {
          select: { id: true, name: true, city: true },
        },
      },
      orderBy: { origin: 'asc' },
    });
  }

  async searchTrips(query: SearchTripsQueryDto) {
    const whereClause: any = {
      status: 'scheduled',
      departureTime: {
        gte: new Date(),
      },
    };

    if (query.origin || query.destination || query.campusId) {
      whereClause.route = {};
      if (query.origin) {
        whereClause.route.origin = { contains: query.origin, mode: 'insensitive' };
      }
      if (query.destination) {
        whereClause.route.destination = { contains: query.destination, mode: 'insensitive' };
      }
      if (query.campusId) {
        whereClause.route.campusId = query.campusId;
      }
    }

    if (query.date) {
      const startOfDay = new Date(query.date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(query.date);
      endOfDay.setHours(23, 59, 59, 999);
      whereClause.departureTime = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    const trips = await this.prisma.trip.findMany({
      where: whereClause,
      include: {
        operator: true,
        route: true,
      },
      orderBy: { departureTime: 'asc' },
    });

    return trips.map((trip) => ({
      ...trip,
      priceMinor: trip.priceMinor.toString(),
    }));
  }

  async getTripById(id: string) {
    const trip = await this.prisma.trip.findUnique({
      where: { id },
      include: {
        operator: true,
        route: true,
        reservations: {
          where: {
            status: { in: ['reserved', 'confirmed'] },
          },
          select: {
            seatNumber: true,
          },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException(`Trip with ID ${id} not found`);
    }

    const occupiedSeats = trip.reservations.map((r) => r.seatNumber);

    return {
      ...trip,
      priceMinor: trip.priceMinor.toString(),
      occupiedSeats,
    };
  }

  async createReservation(userId: string, dto: CreateTicketReservationDto) {
    return this.prisma.$transaction(async (tx) => {
      // Serialize bookings for this trip. Without the row lock two concurrent
      // requests can both observe a free seat and both insert a reservation
      // for it (the old unique index could not prevent this across statuses).
      await tx.$queryRaw`SELECT id FROM trips WHERE id = ${dto.tripId} FOR UPDATE`;

      const trip = await tx.trip.findUnique({
        where: { id: dto.tripId },
        include: { route: true, operator: true },
      });

      if (!trip) {
        throw new NotFoundException('Trip not found');
      }

      if (trip.status !== 'scheduled') {
        throw new BadRequestException('Trip is not available for booking');
      }

      if (dto.seatNumber > trip.totalSeats || dto.seatNumber < 1) {
        throw new BadRequestException(`Seat number must be between 1 and ${trip.totalSeats}`);
      }

      // Check if seat is already reserved
      const existingSeat = await tx.ticketReservation.findFirst({
        where: {
          tripId: dto.tripId,
          seatNumber: dto.seatNumber,
          status: { in: ['reserved', 'confirmed'] },
        },
      });

      if (existingSeat) {
        throw new ConflictException(`Seat ${dto.seatNumber} is already occupied on this trip`);
      }

      if (trip.availableSeats <= 0) {
        throw new BadRequestException('No seats remaining on this trip');
      }

      // Generate verifiable QR code token
      const qrCode = `CF-TRIP-${trip.id.slice(0, 8)}-S${dto.seatNumber}-${randomBytes(4).toString('hex').toUpperCase()}`;

      // Create reservation
      const reservation = await tx.ticketReservation.create({
        data: {
          tripId: trip.id,
          passengerId: userId,
          seatNumber: dto.seatNumber,
          passengerName: dto.passengerName,
          passengerPhone: dto.passengerPhone,
          amountMinor: trip.priceMinor,
          currency: trip.currency,
          status: 'reserved',
          paymentStatus: dto.paymentProvider === 'cash_at_station' ? 'unpaid' : 'pending',
          qrCode,
        },
        include: {
          trip: {
            include: { operator: true, route: true },
          },
        },
      });

      // Decrement available seats with a floor guard: the conditional UPDATE is
// what prevents overselling if capacity changed since the read above.
      const decremented = await tx.trip.updateMany({
        where: { id: trip.id, availableSeats: { gt: 0 } },
        data: {
          availableSeats: { decrement: 1 },
        },
      });
      if (decremented.count === 0) {
        throw new BadRequestException('No seats remaining on this trip');
      }

      await writeAudit(
        tx,
        {
          actorId: userId,
          campusId: trip.route?.campusId ?? null,
          action: 'transport.reserve',
          entityType: 'TicketReservation',
          entityId: reservation.id,
        },
        { throwOnError: true },
      );

      return {
        ...reservation,
        amountMinor: reservation.amountMinor.toString(),
        trip: {
          ...reservation.trip,
          priceMinor: reservation.trip.priceMinor.toString(),
        },
      };
    });
  }

  async getUserReservations(userId: string) {
    const reservations = await this.prisma.ticketReservation.findMany({
      where: { passengerId: userId },
      include: {
        trip: {
          include: { operator: true, route: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return reservations.map((r) => ({
      ...r,
      amountMinor: r.amountMinor.toString(),
      trip: {
        ...r.trip,
        priceMinor: r.trip.priceMinor.toString(),
      },
    }));
  }

  async cancelReservation(userId: string, reservationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const reservation = await tx.ticketReservation.findUnique({
        where: { id: reservationId },
      });

      if (!reservation) {
        throw new NotFoundException('Reservation not found');
      }

      if (reservation.passengerId !== userId) {
        throw new BadRequestException('Not authorized to cancel this reservation');
      }

      if (reservation.status === 'cancelled') {
        throw new BadRequestException('Reservation is already cancelled');
      }

      await tx.$queryRaw`SELECT id FROM trips WHERE id = ${reservation.tripId} FOR UPDATE`;
      const trip = await tx.trip.findUnique({
        where: { id: reservation.tripId },
        include: { route: true },
      });
      if (!trip) {
        throw new NotFoundException('Trip not found');
      }
      if (trip.status === 'completed' || trip.status === 'cancelled' || trip.departureTime <= new Date()) {
        throw new BadRequestException('Cannot cancel a reservation after the trip has departed');
      }

      if (reservation.paymentStatus === 'paid') {
        await this.refundReservationInTx(tx, reservation, trip);
        await tx.ticketReservation.update({
          where: { id: reservationId },
          data: { paymentStatus: 'refunded' },
        });
      }

      const updated = await tx.ticketReservation.update({
        where: { id: reservationId },
        data: { status: 'cancelled' },
      });

      // Release the seat, but never let availableSeats exceed totalSeats.
      await tx.trip.updateMany({
        where: { id: trip.id, availableSeats: { lt: trip.totalSeats } },
        data: {
          availableSeats: { increment: 1 },
        },
      });

      await writeAudit(
        tx,
        {
          actorId: userId,
          campusId: trip.route?.campusId ?? null,
          action: 'transport.cancel',
          entityType: 'TicketReservation',
          entityId: reservationId,
        },
        { throwOnError: true },
      );

      return {
        ...updated,
        amountMinor: updated.amountMinor.toString(),
      };
    });
  }

  async registerDriver(userId: string, dto: RegisterDriverDto) {
    // Check if user already has a driver profile
    const existingDriver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (existingDriver) {
      throw new ConflictException('You already have a driver profile');
    }

    const driver = await this.prisma.driver.create({
      data: {
        userId,
        vehicleType: dto.vehicleType as any,
        vehiclePlate: dto.vehiclePlate,
        vehicleColor: dto.vehicleColor,
        licenseNumber: dto.licenseNumber,
        licenseExpiry: dto.licenseExpiry ? new Date(dto.licenseExpiry) : null,
        status: 'pending',
      },
    });

    return {
      ...driver,
      vehicleType: driver.vehicleType,
    };
  }

  async getDriverProfile(userId: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            phone: true,
            email: true,
          },
        },
      },
    });

    if (!driver) {
      throw new NotFoundException('Driver profile not found');
    }

    return {
      ...driver,
      vehicleType: driver.vehicleType,
    };
  }

  async searchDriverTrips(query: SearchTripsQueryDto) {
    const whereClause: any = {
      status: 'scheduled',
      departureTime: {
        gte: new Date(),
      },
    };

    if (query.origin || query.destination) {
      whereClause.OR = [];
      if (query.origin) {
        whereClause.OR.push({ origin: { contains: query.origin, mode: 'insensitive' } });
      }
      if (query.destination) {
        whereClause.OR.push({ destination: { contains: query.destination, mode: 'insensitive' } });
      }
    }

    if (query.date) {
      const startOfDay = new Date(query.date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(query.date);
      endOfDay.setHours(23, 59, 59, 999);
      whereClause.departureTime = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    const trips = await this.prisma.driverTrip.findMany({
      where: whereClause,
      include: {
        driver: {
          include: {
            user: {
              select: {
                displayName: true,
                phone: true,
              },
            },
          },
        },
        route: true,
      },
      orderBy: { departureTime: 'asc' },
    });

    return trips.map((trip) => ({
      ...trip,
      priceMinor: trip.priceMinor.toString(),
      driver: {
        ...trip.driver,
        vehicleType: trip.driver.vehicleType,
      },
    }));
  }

  async createDriverTrip(userId: string, dto: CreateDriverTripDto) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (!driver) {
      throw new NotFoundException('Driver profile not found. Please register as a driver first.');
    }

    if (driver.status !== 'verified') {
      throw new BadRequestException('Your driver profile must be verified before creating trips');
    }

    const trip = await this.prisma.driverTrip.create({
      data: {
        driverId: driver.id,
        routeId: dto.routeId,
        origin: dto.origin,
        destination: dto.destination,
        departureTime: new Date(dto.departureTime),
        arrivalTime: dto.arrivalTime ? new Date(dto.arrivalTime) : null,
        availableSeats: dto.availableSeats,
        priceMinor: BigInt(dto.priceMinor),
        status: 'scheduled',
      },
      include: {
        driver: {
          include: {
            user: true,
          },
        },
        route: true,
      },
    });

    return {
      ...trip,
      priceMinor: trip.priceMinor.toString(),
      driver: {
        ...trip.driver,
        vehicleType: trip.driver.vehicleType,
      },
    };
  }

  /**
   * Refund a paid ticket to the passenger's wallet from the campus treasury.
   *
   * Gateway money is held by the provider, so the platform pays the passenger
   * back from treasury and records a balanced double-entry refund. Runs inside
   * the cancellation transaction: if the treasury cannot cover it, the whole
   * cancellation rolls back rather than silently keeping the passenger's money.
   */
  private async refundReservationInTx(tx: any, reservation: any, trip: any) {
    const amount: bigint = reservation.amountMinor;
    if (!amount || amount <= 0n) return;

    const membership = await tx.campusMembership.findFirst({
      where: { userId: reservation.passengerId },
    });
    const campusId =
      membership?.campusId ??
      trip.route?.campusId ??
      (await tx.campus.findFirst({ where: { isActive: true } }))?.id;
    if (!campusId) {
      throw new NotFoundException('No campus found to process the ticket refund');
    }

    let studentWallet = await tx.wallet.findUnique({
      where: { userId: reservation.passengerId },
    });
    if (!studentWallet) {
      studentWallet = await tx.wallet.create({
        data: {
          userId: reservation.passengerId,
          campusId,
          walletType: 'student',
          currency: reservation.currency,
          balanceMinor: BigInt(0),
          status: 'active',
        },
      });
    }
    if (studentWallet.status !== 'active') {
      throw new BadRequestException('Passenger wallet is not active; refund the ticket manually');
    }

    const treasury = await tx.wallet.findFirst({
      where: { campusId, walletType: 'campus_treasury' },
    });
    if (!treasury || treasury.balanceMinor < amount) {
      throw new BadRequestException(
        'Campus treasury has insufficient funds to refund this ticket. Refund the passenger manually.',
      );
    }

    const newStudentBalance = studentWallet.balanceMinor + amount;
    const newTreasuryBalance = treasury.balanceMinor - amount;

    const studentUpdate = await tx.wallet.updateMany({
      where: { id: studentWallet.id, version: studentWallet.version },
      data: { balanceMinor: newStudentBalance, version: { increment: 1 } },
    });
    if (studentUpdate.count === 0) {
      throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
    }
    const treasuryUpdate = await tx.wallet.updateMany({
      where: {
        id: treasury.id,
        version: treasury.version,
        balanceMinor: { gte: amount },
      },
      data: { balanceMinor: newTreasuryBalance, version: { increment: 1 } },
    });
    if (treasuryUpdate.count === 0) {
      throw new BadRequestException('Concurrent wallet transaction conflict. Please retry.');
    }

    await tx.walletTransaction.create({
      data: {
        campusId,
        referenceNumber: `REFUND-TICKET-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        category: 'refund',
        state: 'succeeded',
        amountMinor: amount,
        feeMinor: BigInt(0),
        currency: reservation.currency,
        description: `Refund for cancelled ticket ${reservation.id}`,
        completedAt: new Date(),
        entries: {
          create: [
            {
              walletId: studentWallet.id,
              entryType: 'credit',
              amountMinor: amount,
              currency: reservation.currency,
              balanceAfter: newStudentBalance,
            },
            {
              walletId: treasury.id,
              entryType: 'debit',
              amountMinor: amount,
              currency: reservation.currency,
              balanceAfter: newTreasuryBalance,
            },
          ],
        },
      },
    });

    const payment = await tx.payment.findFirst({
      where: { reservationId: reservation.id, status: 'paid' },
      orderBy: { createdAt: 'desc' },
    });
    if (payment) {
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'refunded' } });
    }
  }
}
