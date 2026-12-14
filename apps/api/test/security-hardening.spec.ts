import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ZodValidationPipe } from '../src/common/pipes/zod-validation.pipe';
import { CreateOrderSchema } from '@campusflow/contracts';
import { PaymentsService, gatewaySecret } from '../src/payments/payments.service';

describe('ZodValidationPipe (money-path input validation)', () => {
  const pipe = new ZodValidationPipe(CreateOrderSchema);
  const metadata = {} as any;
  const validBody = {
    campusId: '1c271dbc-bfa3-48fe-b184-5b35211e4076',
    businessId: '0bf3972e-20a4-4b29-b190-e67fb185118f',
    items: [{ productId: '9f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', quantity: 2 }],
  };

  it('accepts a valid body', () => {
    expect(pipe.transform(validBody, metadata)).toMatchObject({ items: [{ quantity: 2 }] });
  });

  it('rejects a negative quantity (previously minted stock / negative totals)', () => {
    expect(() =>
      pipe.transform({ ...validBody, items: [{ ...validBody.items[0], quantity: -1000000 }] }, metadata),
    ).toThrow(BadRequestException);
  });

  it('rejects a zero or fractional quantity', () => {
    expect(() =>
      pipe.transform({ ...validBody, items: [{ ...validBody.items[0], quantity: 0 }] }, metadata),
    ).toThrow(BadRequestException);
    expect(() =>
      pipe.transform({ ...validBody, items: [{ ...validBody.items[0], quantity: 1.5 }] }, metadata),
    ).toThrow(BadRequestException);
  });

  it('rejects a non-UUID business id', () => {
    expect(() => pipe.transform({ ...validBody, businessId: 'not-a-uuid' }, metadata)).toThrow(
      BadRequestException,
    );
  });

  it('strips unknown keys instead of rejecting them (older clients keep working)', () => {
    const result: any = pipe.transform({ ...validBody, legacyField: true }, metadata);
    expect(result.legacyField).toBeUndefined();
  });
});

describe('gatewaySecret', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('returns the configured value', () => {
    process.env.TEST_GATEWAY_KEY = 'real-key';
    expect(gatewaySecret('TEST_GATEWAY_KEY', 'dev-fallback')).toBe('real-key');
    delete process.env.TEST_GATEWAY_KEY;
  });

  it('uses the development fallback outside production', () => {
    delete process.env.TEST_GATEWAY_KEY;
    process.env.NODE_ENV = 'development';
    expect(gatewaySecret('TEST_GATEWAY_KEY', 'dev-fallback')).toBe('dev-fallback');
  });

  it('refuses the development fallback in production', () => {
    delete process.env.TEST_GATEWAY_KEY;
    process.env.NODE_ENV = 'production';
    expect(() => gatewaySecret('TEST_GATEWAY_KEY', 'dev-fallback')).toThrow(/must be configured/);
  });
});

describe('PaymentsService webhook hardening', () => {
  const originalMode = process.env.PAYMENT_GATEWAY_MODE;

  afterEach(() => {
    process.env.PAYMENT_GATEWAY_MODE = originalMode;
  });

  function buildService(payment: any, order: any) {
    const prisma: any = {
      payment: { findFirst: jest.fn().mockResolvedValue(payment) },
      order: { findUnique: jest.fn().mockResolvedValue(order), update: jest.fn() },
      ticketReservation: { findUnique: jest.fn(), update: jest.fn() },
      notification: { create: jest.fn() },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    return { service: new PaymentsService(prisma), prisma };
  }

  it('requires a signature in sandbox mode (previously only live was protected)', async () => {
    process.env.PAYMENT_GATEWAY_MODE = 'sandbox';
    const { service } = buildService(
      { id: 'p1', provider: 'telebirr', providerReference: 'REF-1', amountMinor: BigInt(100) },
      { id: 'o1', status: 'pending' },
    );

    await expect(
      service.handleWebhook({ provider: 'telebirr', providerReference: 'REF-1', status: 'succeeded' } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses to mark a cancelled order as paid', async () => {
    process.env.PAYMENT_GATEWAY_MODE = 'simulation';
    const { service, prisma } = buildService(
      { id: 'p1', provider: 'telebirr', providerReference: 'REF-1', amountMinor: BigInt(100), orderId: 'o1' },
      { id: 'o1', status: 'cancelled', customerId: 'u1' },
    );

    await expect(
      service.handleWebhook({ provider: 'telebirr', providerReference: 'REF-1', status: 'succeeded' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.order.update).not.toHaveBeenCalled();
  });
});