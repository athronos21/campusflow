import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface ReconciliationReport {
  date: string;
  totalPayments: number;
  totalAmount: bigint;
  paidPayments: number;
  paidAmount: bigint;
  pendingPayments: number;
  pendingAmount: bigint;
  failedPayments: number;
  failedAmount: bigint;
  discrepancies: Array<{
    paymentId: string;
    reference: string;
    issue: string;
  }>;
}

@Injectable()
export class ReconciliationService {
  constructor(private readonly prisma: PrismaService) {}

  async generateDailyReport(date?: string): Promise<ReconciliationReport> {
    const targetDate = date ? new Date(date) : new Date();
    const startOfDay = new Date(targetDate.setHours(0, 0, 0, 0));
    const endOfDay = new Date(targetDate.setHours(23, 59, 59, 999));

    const payments = await this.prisma.payment.findMany({
      where: {
        createdAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      include: {
        order: true,
        reservation: true,
      },
    });

    const totalPayments = payments.length;
    const totalAmount = payments.reduce((sum, p) => sum + p.amountMinor, BigInt(0));
    
    const paidPayments = payments.filter(p => p.status === 'paid');
    const paidAmount = paidPayments.reduce((sum, p) => sum + p.amountMinor, BigInt(0));
    
    const pendingPayments = payments.filter(p => p.status === 'pending');
    const pendingAmount = pendingPayments.reduce((sum, p) => sum + p.amountMinor, BigInt(0));
    
    const failedPayments = payments.filter(p => p.status === 'failed');
    const failedAmount = failedPayments.reduce((sum, p) => sum + p.amountMinor, BigInt(0));

    // Detect discrepancies
    const discrepancies: ReconciliationReport['discrepancies'] = [];

    // Check for payments marked paid but order/reservation not updated
    for (const payment of paidPayments) {
      if (payment.orderId) {
        const order = await this.prisma.order.findUnique({
          where: { id: payment.orderId },
        });
        if (order && order.paymentStatus !== 'paid') {
          discrepancies.push({
            paymentId: payment.id,
            reference: payment.providerReference,
            issue: 'Payment marked paid but order not updated',
          });
        }
      }
      if (payment.reservationId) {
        const reservation = await this.prisma.ticketReservation.findUnique({
          where: { id: payment.reservationId },
        });
        if (reservation && reservation.paymentStatus !== 'paid') {
          discrepancies.push({
            paymentId: payment.id,
            reference: payment.providerReference,
            issue: 'Payment marked paid but reservation not updated',
          });
        }
      }
    }

    // Check for orders/reservations marked paid but no payment record
    const paidOrders = await this.prisma.order.findMany({
      where: {
        paymentStatus: 'paid',
        createdAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });

    for (const order of paidOrders) {
      const payment = await this.prisma.payment.findFirst({
        where: {
          orderId: order.id,
          status: 'paid',
        },
      });
      if (!payment) {
        discrepancies.push({
          paymentId: 'N/A',
          reference: `Order ${order.id}`,
          issue: 'Order marked paid but no payment record found',
        });
      }
    }

    const paidReservations = await this.prisma.ticketReservation.findMany({
      where: {
        paymentStatus: 'paid',
        createdAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });

    for (const reservation of paidReservations) {
      const payment = await this.prisma.payment.findFirst({
        where: {
          reservationId: reservation.id,
          status: 'paid',
        },
      });
      if (!payment) {
        discrepancies.push({
          paymentId: 'N/A',
          reference: `Reservation ${reservation.id}`,
          issue: 'Reservation marked paid but no payment record found',
        });
      }
    }

    return {
      date: targetDate.toISOString().split('T')[0],
      totalPayments,
      totalAmount,
      paidPayments: paidPayments.length,
      paidAmount,
      pendingPayments: pendingPayments.length,
      pendingAmount,
      failedPayments: failedPayments.length,
      failedAmount,
      discrepancies,
    };
  }

  async getReconciliationSummary(days: number = 7): Promise<any> {
    const reports = [];
    const today = new Date();

    for (let i = 0; i < days; i++) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const report = await this.generateDailyReport(date.toISOString().split('T')[0]);
      reports.push(report);
    }

    const summary = {
      period: `Last ${days} days`,
      totalPayments: reports.reduce((sum, r) => sum + r.totalPayments, 0),
      totalAmount: reports.reduce((sum, r) => sum + r.totalAmount, BigInt(0)),
      totalPaid: reports.reduce((sum, r) => sum + r.paidPayments, 0),
      totalPaidAmount: reports.reduce((sum, r) => sum + r.paidAmount, BigInt(0)),
      totalPending: reports.reduce((sum, r) => sum + r.pendingPayments, 0),
      totalPendingAmount: reports.reduce((sum, r) => sum + r.pendingAmount, BigInt(0)),
      totalFailed: reports.reduce((sum, r) => sum + r.failedPayments, 0),
      totalFailedAmount: reports.reduce((sum, r) => sum + r.failedAmount, BigInt(0)),
      totalDiscrepancies: reports.reduce((sum, r) => sum + r.discrepancies.length, 0),
      dailyReports: reports,
    };

    return summary;
  }
}
