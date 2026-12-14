import { BadRequestException } from '@nestjs/common';
import { TransportService } from '../src/transport/transport.service';

describe('TransportService seat integrity', () => {
  let service: TransportService;
  let tx: any;

  const trip = {
    id: 'trip-1',
    status: 'scheduled',
    totalSeats: 40,
    availableSeats: 5,
    priceMinor: BigInt(5000),
    currency: 'ETB',
    departureTime: new Date(Date.now() + 6 * 60 * 60 * 1000),
    route: { id: 'route-1' },
    operator: { id: 'op-1' },
  };

  const dto = {
    tripId: 'trip-1',
    seatNumber: 5,
    passengerName: 'Student One',
    passengerPhone: '+251911223344',
    paymentProvider: 'cash_at_station',
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      trip: {
        findUnique: jest.fn().mockResolvedValue(trip),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      ticketReservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        create: jest.fn().mockResolvedValue({
          id: 'res-1',
          tripId: 'trip-1',
          seatNumber: 5,
          amountMinor: BigInt(5000),
          status: 'reserved',
          trip,
        }),
        update: jest.fn(),
      },
    };
    const prisma: any = { $transaction: jest.fn(async (fn: any) => fn(tx)) };
    service = new TransportService(prisma);
  });

  it('locks the trip row and decrements seats with a floor guard', async () => {
    await service.createReservation('user-1', dto as any);

    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.trip.updateMany).toHaveBeenCalledWith({
      where: { id: 'trip-1', availableSeats: { gt: 0 } },
      data: { availableSeats: { decrement: 1 } },
    });
  });

  it('rejects the booking when the guarded decrement finds no remaining seat', async () => {
    tx.trip.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.createReservation('user-1', dto as any)).rejects.toThrow(
      /No seats remaining/,
    );
  });

  it('rejects a seat that is already reserved or confirmed', async () => {
    tx.ticketReservation.findFirst.mockResolvedValue({ id: 'other', seatNumber: 5 });

    await expect(service.createReservation('user-1', dto as any)).rejects.toThrow(
      /already occupied/,
    );
  });

  it('releases the seat on cancellation without exceeding capacity', async () => {
    tx.ticketReservation.findUnique.mockResolvedValue({
      id: 'res-1',
      tripId: 'trip-1',
      passengerId: 'user-1',
      status: 'confirmed',
      amountMinor: BigInt(5000),
    });
    tx.ticketReservation.update.mockResolvedValue({
      id: 'res-1',
      status: 'cancelled',
      amountMinor: BigInt(5000),
    });

    await service.cancelReservation('user-1', 'res-1');

    expect(tx.trip.updateMany).toHaveBeenCalledWith({
      where: { id: 'trip-1', availableSeats: { lt: 40 } },
      data: { availableSeats: { increment: 1 } },
    });
  });

  it('refuses cancellation after the trip has departed', async () => {
    tx.ticketReservation.findUnique.mockResolvedValue({
      id: 'res-1',
      tripId: 'trip-1',
      passengerId: 'user-1',
      status: 'confirmed',
    });
    tx.trip.findUnique.mockResolvedValue({
      ...trip,
      departureTime: new Date(Date.now() - 60 * 60 * 1000),
    });

    await expect(service.cancelReservation('user-1', 'res-1')).rejects.toThrow(/departed/);
  });

  it('refuses cancellation by a different passenger', async () => {
    tx.ticketReservation.findUnique.mockResolvedValue({
      id: 'res-1',
      tripId: 'trip-1',
      passengerId: 'user-1',
      status: 'confirmed',
    });

    await expect(service.cancelReservation('user-2', 'res-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refunds a paid ticket to the passenger wallet from treasury on cancellation', async () => {
    tx.ticketReservation.findUnique.mockResolvedValue({
      id: 'res-1',
      tripId: 'trip-1',
      passengerId: 'user-1',
      status: 'confirmed',
      paymentStatus: 'paid',
      amountMinor: BigInt(5000),
      currency: 'ETB',
    });
    tx.ticketReservation.update.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'res-1', amountMinor: BigInt(5000), ...data }),
    );
    tx.campusMembership = { findFirst: jest.fn().mockResolvedValue({ campusId: 'campus-1' }) };
    tx.campus = { findFirst: jest.fn() };
    tx.wallet = {
      findUnique: jest.fn().mockResolvedValue({
        id: 'w-student',
        userId: 'user-1',
        status: 'active',
        balanceMinor: BigInt(1000),
        version: 1,
      }),
      findFirst: jest.fn().mockResolvedValue({
        id: 'w-treasury',
        balanceMinor: BigInt(100000),
        version: 1,
      }),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    tx.walletTransaction = { create: jest.fn().mockResolvedValue({}) };
    tx.payment = {
      findFirst: jest.fn().mockResolvedValue({ id: 'pay-1' }),
      update: jest.fn().mockResolvedValue({}),
    };

    await service.cancelReservation('user-1', 'res-1');

    expect(tx.walletTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ category: 'refund', amountMinor: BigInt(5000) }),
      }),
    );
    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'refunded' },
    });
    expect(tx.ticketReservation.update).toHaveBeenCalledWith({
      where: { id: 'res-1' },
      data: { paymentStatus: 'refunded' },
    });
  });

  it('rolls back the cancellation when the treasury cannot fund the refund', async () => {
    tx.ticketReservation.findUnique.mockResolvedValue({
      id: 'res-1',
      tripId: 'trip-1',
      passengerId: 'user-1',
      status: 'confirmed',
      paymentStatus: 'paid',
      amountMinor: BigInt(5000),
      currency: 'ETB',
    });
    tx.campusMembership = { findFirst: jest.fn().mockResolvedValue({ campusId: 'campus-1' }) };
    tx.campus = { findFirst: jest.fn() };
    tx.wallet = {
      findUnique: jest.fn().mockResolvedValue({
        id: 'w-student',
        userId: 'user-1',
        status: 'active',
        balanceMinor: BigInt(0),
        version: 1,
      }),
      findFirst: jest.fn().mockResolvedValue({
        id: 'w-treasury',
        balanceMinor: BigInt(1),
        version: 1,
      }),
      create: jest.fn(),
      updateMany: jest.fn(),
    };

    await expect(service.cancelReservation('user-1', 'res-1')).rejects.toThrow(
      /insufficient funds/,
    );
    expect(tx.ticketReservation.update).not.toHaveBeenCalled();
  });
});