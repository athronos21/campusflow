import { VerifyEtService, PROVIDER_TO_BANK_MAP } from '../src/payments/verify-et.service';

describe('VerifyEtService', () => {
  let service: VerifyEtService;
  let originalFetch: typeof fetch;
  let mockFetch: jest.Mock;

  const jsonResponse = (body: any, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  });

  const completedResponse = (overrides: Record<string, any> = {}) => ({
    success: true,
    message: 'Transaction verified successfully.',
    data: [
      {
        bank: 'telebirr',
        status: 'success',
        verified: true,
        amount: 150,
        currency: 'ETB',
        senderName: 'Natnael Birhanu',
        receiverName: 'CampusFlow',
        receiverAccount: '2519****0897',
        referenceNumber: 'TB-REF-123',
        receiptNumber: null,
        timestamp: '2026-02-20T12:00:00.000Z',
        ...overrides,
      },
    ],
    requestId: 'req-1',
    verification: {
      requestId: 'req-1',
      processingStatus: 'completed',
      status: 'success',
      verified: true,
    },
    links: { statusUrl: '/api/verify/req-1' },
  });

  beforeEach(() => {
    service = new VerifyEtService();
    originalFetch = global.fetch;
    mockFetch = jest.fn() as any;
    global.fetch = mockFetch as any;
    process.env.VERIFY_ET_API_KEY = 'test-api-key-123';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    delete process.env.VERIFY_ET_API_KEY;
    delete process.env.VERIFY_ET_BASE_URL;
  });

  describe('getApiKey', () => {
    it('throws 401 when VERIFY_ET_API_KEY is not set', () => {
      delete process.env.VERIFY_ET_API_KEY;
      const apiKeyFn = (service as any).getApiKey.bind(service);
      expect(() => apiKeyFn()).toThrow(expect.objectContaining({ status: 401 }));
    });

    it('returns the configured key', () => {
      const apiKeyFn = (service as any).getApiKey.bind(service);
      expect(apiKeyFn()).toBe('test-api-key-123');
    });
  });

  describe('generateIdempotencyKey', () => {
    it('is deterministic and differs by input', () => {
      const genFn = (service as any).generateIdempotencyKey.bind(service);
      const a = genFn('telebirr', 'TB-REF-123', BigInt(150000));
      const b = genFn('telebirr', 'TB-REF-123', BigInt(150000));
      const c = genFn('telebirr', 'TB-REF-123', BigInt(200000));
      expect(a).toBe(b);
      expect(a).not.toBe(c);
      expect(a.length).toBe(64);
    });
  });

  describe('PROVIDER_TO_BANK_MAP', () => {
    it('uses the exact Verify.ET bank codes', () => {
      const expectedMappings: Record<string, string> = {
        telebirr: 'telebirr',
        cbe: 'cbe',
        boa: 'boa',
        awash: 'awash',
        dashen: 'dashen',
        siinqee: 'siinqee',
        kaafi_ebirr: 'kaafiebirr',
        coopay_ebirr: 'coopayebirr',
        mpesa: 'mpesa',
        cbe_birr: 'cbebirr',
      };

      for (const [provider, bank] of Object.entries(expectedMappings)) {
        expect(PROVIDER_TO_BANK_MAP[provider]).toBe(bank);
      }
    });

    it('does not map chapa (aggregator, not a bank)', () => {
      expect(PROVIDER_TO_BANK_MAP['chapa']).toBeUndefined();
    });
  });

  describe('verifyPayment', () => {
    it('submits Telebirr with transactionNumber and an 8000ms wait', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedResponse()));

      const result = await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000));

      expect(mockFetch).toHaveBeenCalledWith(
        'https://verify.et/api/verify?waitMs=8000',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': 'test-api-key-123',
            'Idempotency-Key': expect.any(String),
          },
          body: JSON.stringify({ bank: 'telebirr', transactionNumber: 'TB-REF-123' }),
        }),
      );
      expect(result.status).toBe('verified');
      expect(result.transaction_id).toBe('req-1');
      expect(result.data.amount).toBe(150);
      expect(result.data.sender).toBe('Natnael Birhanu');
      expect(result.data.currency).toBe('ETB');
    });

    it('submits CBE receipts as reference with a 5000ms wait', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(completedResponse({ bank: 'cbe', senderName: 'Abebe Bikila' })),
      );

      await service.verifyPayment('cbe', 'fHCxyExampleRcpt1', BigInt(15000));

      expect(mockFetch).toHaveBeenCalledWith(
        'https://verify.et/api/verify?waitMs=5000',
        expect.objectContaining({
          body: JSON.stringify({ bank: 'cbe', reference: 'fHCxyExampleRcpt1' }),
        }),
      );
    });

    it('requires a phone number for CBE Birr and sends receiptNumber + phone', async () => {
      await expect(
        service.verifyPayment('cbe_birr', 'CBE-REF-456', BigInt(25050)),
      ).rejects.toThrow(/phone number/i);

      mockFetch.mockResolvedValueOnce(
        jsonResponse(completedResponse({ bank: 'cbebirr', amount: 250.5 })),
      );

      const result = await service.verifyPayment('cbe_birr', 'CBE-REF-456', BigInt(25050), {
        phone: '+251911223344',
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({
            bank: 'cbebirr',
            receiptNumber: 'CBE-REF-456',
            phone: '+251911223344',
          }),
        }),
      );
      expect(result.status).toBe('verified');
    });

    it('forwards accountNumber / accountSuffix and settlementAccount', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedResponse({ bank: 'boa' })));

      await service.verifyPayment('boa', 'FT26EXAMPLE1', BigInt(10000), {
        accountNumber: '12345678',
        accountSuffix: '45678',
        settlementAccount: '0939080897',
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({
            bank: 'boa',
            reference: 'FT26EXAMPLE1',
            accountNumber: '12345678',
            accountSuffix: '45678',
            settlementAccount: '0939080897',
          }),
        }),
      );
    });

    it('handles a queued 202 by replaying once and returning the completed result', async () => {
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse(
            {
              success: true,
              message: 'Verification queued.',
              data: [],
              requestId: 'req-2',
              verification: {
                requestId: 'req-2',
                processingStatus: 'queued',
                status: 'pending',
                verified: false,
              },
              links: { statusUrl: '/api/verify/req-2', pollAfterMs: 0 },
            },
            202,
          ),
        )
        .mockResolvedValueOnce(jsonResponse(completedResponse({ referenceNumber: 'req-2' })));

      const result = await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000));

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.status).toBe('verified');
    });

    it('reports pending when the replay is still queued', async () => {
      const queued = jsonResponse(
        {
          success: true,
          data: [],
          requestId: 'req-3',
          verification: { requestId: 'req-3', status: 'pending', verified: false },
          links: { pollAfterMs: 0 },
        },
        202,
      );
      mockFetch.mockResolvedValueOnce(queued).mockResolvedValueOnce(queued);

      const result = await service.verifyPayment('mpesa', 'MPESA-1', BigInt(10000));

      expect(result.status).toBe('pending');
    });

    it('maps a 422 to a 400 with the provider error code', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          {
            success: false,
            message: 'Invalid bank-specific payload',
            error: { code: 'MISSING_PHONE' },
          },
          422,
        ),
      );

      await expect(
        service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000)),
      ).rejects.toThrow(/MISSING_PHONE/);
    });

    it('throws 401 for an invalid API key', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse({ success: false, error: { code: 'UNAUTHORIZED' } }, 401),
      );

      await expect(
        service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000)),
      ).rejects.toThrow(expect.objectContaining({ status: 401 }));
    });

    it('throws 400 for an unsupported provider', async () => {
      await expect(
        service.verifyPayment('unknown_provider' as any, 'REF-123', BigInt(15000)),
      ).rejects.toThrow(expect.objectContaining({ status: 400 }));
    });

    it('honours a custom waitMs', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedResponse()));

      await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000), 3000);

      expect(mockFetch).toHaveBeenCalledWith(
        'https://verify.et/api/verify?waitMs=3000',
        expect.anything(),
      );
    });

    it('uses VERIFY_ET_BASE_URL when configured', async () => {
      process.env.VERIFY_ET_BASE_URL = 'https://sandbox.verify.et/';
      mockFetch.mockResolvedValueOnce(jsonResponse(completedResponse()));

      await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000));

      expect(mockFetch).toHaveBeenCalledWith(
        'https://sandbox.verify.et/api/verify?waitMs=8000',
        expect.anything(),
      );
    });

    it('still understands the older flat response shape', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse({
          status: 'verified',
          transaction_id: 'vrf_legacy',
          data: { amount: 150, sender: 'Legacy User', provider: 'telebirr' },
        }),
      );

      const result = await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000));

      expect(result.status).toBe('verified');
      expect(result.data.amount).toBe(150);
      expect(result.data.sender).toBe('Legacy User');
    });
  });

  describe('crossCheckAmount', () => {
    const response = (amount: number) =>
      ({
        status: 'verified',
        transaction_id: 'req-1',
        requestId: 'req-1',
        data: { amount, sender: 'User', provider: 'telebirr' },
      }) as any;

    it('matches equal amounts', () => {
      const result = service.crossCheckAmount(response(150), BigInt(15000), BigInt(0));
      expect(result).toEqual({
        matched: true,
        verifiedAmountMinor: BigInt(15000),
        differenceMinor: BigInt(0),
      });
    });

    it('detects a mismatch', () => {
      const result = service.crossCheckAmount(response(200), BigInt(15000), BigInt(0));
      expect(result.matched).toBe(false);
      expect(result.differenceMinor).toBe(BigInt(5000));
    });

    it('allows a tolerance', () => {
      const result = service.crossCheckAmount(response(150.5), BigInt(15000), BigInt(100));
      expect(result.matched).toBe(true);
      expect(result.differenceMinor).toBe(BigInt(50));
    });
  });
});