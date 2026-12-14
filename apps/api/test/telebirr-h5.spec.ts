import { generateKeyPairSync } from 'crypto';
import { InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import {
  buildCanonicalString,
  signWithPrivateKey,
  verifyWithPublicKey,
} from '../src/payments/providers/telebirr-crypto';
import {
  TELEBIRR_H5,
  TelebirrH5Provider,
  missingTelebirrConfig,
} from '../src/payments/providers/telebirr-h5.provider';
import { PaymentsService } from '../src/payments/payments.service';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const fullConfig = {
  apiBaseUrl: 'https://api.telebirr.test',
  appId: 'app-1',
  shortCode: '123456',
  merchantPrivateKey: privateKey,
  telebirrPublicKey: publicKey,
  notifyUrl: 'https://api.campusflow.test/api/v1/payments/webhook',
  returnUrl: 'https://campusflow.test/orders',
};

const TELEBIRR_ENV_KEYS = [
  'PAYMENT_GATEWAY_MODE',
  'TELEBIRR_API_BASE_URL',
  'TELEBIRR_APP_ID',
  'TELEBIRR_SHORT_CODE',
  'TELEBIRR_MERCHANT_PRIVATE_KEY',
  'TELEBIRR_PUBLIC_KEY',
  'TELEBIRR_NOTIFY_URL',
  'TELEBIRR_RETURN_URL',
  'TELEBIRR_APP_KEY',
] as const;

describe('Telebirr canonical string', () => {
  it('sorts keys, skips sign/sign_type and empty values', () => {
    expect(
      buildCanonicalString({ b: '2', a: '1', sign: 'x', sign_type: 'y', empty: '', nil: null }),
    ).toBe('a=1&b=2');
  });
});

describe('Telebirr RSA signatures', () => {
  it('round-trips sign and verify', () => {
    const canonical = 'appid=app-1&totalAmount=125.00';
    const signature = signWithPrivateKey(canonical, privateKey);
    expect(verifyWithPublicKey(canonical, signature, publicKey)).toBe(true);
  });

  it('rejects a tampered canonical string', () => {
    const signature = signWithPrivateKey('appid=app-1&totalAmount=125.00', privateKey);
    expect(verifyWithPublicKey('appid=app-1&totalAmount=999.00', signature, publicKey)).toBe(false);
  });

  it('rejects a malformed signature instead of throwing', () => {
    expect(verifyWithPublicKey('a=1', 'not-base64!!', publicKey)).toBe(false);
  });
});

describe('TelebirrH5Provider', () => {
  it('reports which configuration is missing', () => {
    const missing = missingTelebirrConfig({ apiBaseUrl: 'x' });
    expect(missing).toEqual(
      expect.arrayContaining(['appId', 'shortCode', 'merchantPrivateKey', 'telebirrPublicKey', 'notifyUrl']),
    );
    expect(new TelebirrH5Provider({}).isConfigured()).toBe(false);
  });

  it('builds a signed pre-order request verifiable with the public key', () => {
    const provider = new TelebirrH5Provider(fullConfig);
    expect(provider.isConfigured()).toBe(true);

    const checkout = provider.buildCheckout({
      outTradeNo: 'TB-1',
      totalAmount: '125.00',
      subject: 'CampusFlow order',
      timestamp: '1700000000000',
      nonce: 'abc123',
    });

    expect(checkout.submissionUrl).toBe(
      `https://api.telebirr.test${TELEBIRR_H5.preOrderPath}`,
    );
    expect(checkout.params[TELEBIRR_H5.fields.sign]).toBe(checkout.signature);
    expect(checkout.params[TELEBIRR_H5.fields.signType]).toBe('SHA256WithRSA');
    expect(checkout.params[TELEBIRR_H5.fields.totalAmount]).toBe('125.00');

    const canonical = buildCanonicalString(checkout.params);
    expect(verifyWithPublicKey(canonical, checkout.signature, publicKey)).toBe(true);
  });

  it('verifies a provider callback and rejects tampering', () => {
    const provider = new TelebirrH5Provider(fullConfig);
    const payload = {
      out_trade_no: 'TB-1',
      trade_status: 'SUCCESS',
      total_amount: '125.00',
    };
    const signature = signWithPrivateKey(buildCanonicalString(payload), privateKey);

    expect(provider.verifyCallback(payload, signature)).toBe(true);
    expect(provider.verifyCallback({ ...payload, total_amount: '1.00' }, signature)).toBe(false);
    expect(provider.verifyCallback({}, signature)).toBe(false);
    expect(provider.verifyCallback(payload, undefined)).toBe(false);
  });

  it('maps verified callback statuses', () => {
    const provider = new TelebirrH5Provider(fullConfig);

    expect(
      provider.extractCallback({ out_trade_no: 'TB-1', trade_status: 'SUCCESS' }),
    ).toEqual({ providerReference: 'TB-1', status: 'succeeded', totalAmount: null });
    expect(
      provider.extractCallback({ out_trade_no: 'TB-1', trade_status: 'FAILED', total_amount: '5.00' }),
    ).toEqual({ providerReference: 'TB-1', status: 'failed', totalAmount: '5.00' });
    expect(
      provider.extractCallback({ out_trade_no: 'TB-1', trade_status: 'refunded' })?.status,
    ).toBe('refunded');
  });

  it('returns null for unrecognised callback payloads', () => {
    const provider = new TelebirrH5Provider(fullConfig);
    expect(provider.extractCallback({ out_trade_no: 'TB-1', trade_status: 'WHAT' })).toBeNull();
    expect(provider.extractCallback({ trade_status: 'SUCCESS' })).toBeNull();
    expect(provider.extractCallback({ out_trade_no: '' })).toBeNull();
  });
});

describe('PaymentsService live mode fails closed', () => {
  const original = Object.fromEntries(TELEBIRR_ENV_KEYS.map((key) => [key, process.env[key]]));

  afterEach(() => {
    for (const key of TELEBIRR_ENV_KEYS) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  function clearTelebirrEnv() {
    for (const key of TELEBIRR_ENV_KEYS) delete process.env[key];
  }

  it('refuses live initialization when the merchant configuration is absent', async () => {
    clearTelebirrEnv();
    process.env.PAYMENT_GATEWAY_MODE = 'live';

    const prisma: any = {
      order: {
        findUnique: async () => ({
          id: 'o1',
          customerId: 'u1',
          paymentStatus: 'unpaid',
          totalMinor: BigInt(12500),
          currency: 'ETB',
        }),
      },
      payment: { create: async ({ data }: any) => ({ id: 'pay-1', status: 'pending', ...data }) },
    };
    const service = new PaymentsService(prisma);

    await expect(
      service.initializePayment('u1', {
        orderId: '1c271dbc-bfa3-48fe-b184-5b35211e4076',
        provider: 'telebirr',
      } as any),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('rejects a live webhook that has no raw payload', async () => {
    clearTelebirrEnv();
    process.env.PAYMENT_GATEWAY_MODE = 'live';
    const service = new PaymentsService({} as any);

    await expect(
      service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-1',
        status: 'succeeded',
        signature: 'abc',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a live webhook signed with the wrong key', async () => {
    clearTelebirrEnv();
    process.env.PAYMENT_GATEWAY_MODE = 'live';
    process.env.TELEBIRR_PUBLIC_KEY = publicKey;
    const service = new PaymentsService({} as any);

    await expect(
      service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-1',
        status: 'succeeded',
        signature: 'ZmFrZQ==',
        payload: { out_trade_no: 'TB-1', trade_status: 'SUCCESS' },
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a correctly signed live webhook (and continues to the payment lookup)', async () => {
    clearTelebirrEnv();
    process.env.PAYMENT_GATEWAY_MODE = 'live';
    process.env.TELEBIRR_PUBLIC_KEY = publicKey;

    const payload = { out_trade_no: 'TB-1', trade_status: 'SUCCESS' };
    const signature = signWithPrivateKey(buildCanonicalString(payload), privateKey);

    const prisma: any = {
      payment: { findFirst: async () => null },
    };
    const service = new PaymentsService(prisma);

    // Signature passes, then the missing payment record is reported as 404.
    await expect(
      service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-1',
        status: 'succeeded',
        signature,
        payload,
      } as any),
    ).rejects.toThrow(/not found/i);
  });

  it('rejects a signed payload reused for a different reference (substitution)', async () => {
    clearTelebirrEnv();
    process.env.PAYMENT_GATEWAY_MODE = 'live';
    process.env.TELEBIRR_PUBLIC_KEY = publicKey;

    const payload = { out_trade_no: 'TB-1', trade_status: 'SUCCESS' };
    const signature = signWithPrivateKey(buildCanonicalString(payload), privateKey);
    const service = new PaymentsService({} as any);

    await expect(
      service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-OTHER',
        status: 'succeeded',
        signature,
        payload,
      } as any),
    ).rejects.toThrow(/reference does not match/i);
  });

  it('rejects a signed payload whose status was changed in the request', async () => {
    clearTelebirrEnv();
    process.env.PAYMENT_GATEWAY_MODE = 'live';
    process.env.TELEBIRR_PUBLIC_KEY = publicKey;

    const payload = { out_trade_no: 'TB-1', trade_status: 'FAILED' };
    const signature = signWithPrivateKey(buildCanonicalString(payload), privateKey);
    const service = new PaymentsService({} as any);

    await expect(
      service.handleWebhook({
        provider: 'telebirr',
        providerReference: 'TB-1',
        status: 'succeeded',
        signature,
        payload,
      } as any),
    ).rejects.toThrow(/status does not match/i);
  });
});