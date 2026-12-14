import { VerifyEtService, PROVIDER_TO_BANK_MAP } from '../src/payments/verify-et.service';

describe('VerifyEtService', () => {
  let service: VerifyEtService;
  let originalFetch: typeof fetch;
  let mockFetch: jest.Mock;

  beforeEach(() => {
    service = new VerifyEtService();
    originalFetch = global.fetch;
    mockFetch = jest.fn() as any;
    global.fetch = mockFetch as any;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    delete process.env.VERIFY_ET_API_KEY;
  });

  describe('getApiKey', () => {
    it('should throw UnauthorizedException when VERIFY_ET_API_KEY is not set', () => {
      delete process.env.VERIFY_ET_API_KEY;
      // Access private method via any cast
      const apiKeyFn = (service as any).getApiKey.bind(service);
      expect(() => apiKeyFn()).toThrow(
        expect.objectContaining({
          status: 401,
        }),
      );
    });

    it('should return the API key when set', () => {
      process.env.VERIFY_ET_API_KEY = 'test-api-key-123';
      const apiKeyFn = (service as any).getApiKey.bind(service);
      expect(apiKeyFn()).toBe('test-api-key-123');
    });
  });

  describe('generateIdempotencyKey', () => {
    it('should generate a deterministic SHA-256 hash', () => {
      const genFn = (service as any).generateIdempotencyKey.bind(service);
      const key1 = genFn('telebirr', 'TB-REF-123', BigInt(150000));
      const key2 = genFn('telebirr', 'TB-REF-123', BigInt(150000));
      expect(key1).toBe(key2);
      expect(key1.length).toBe(64); // SHA-256 hex length
    });

    it('should produce different keys for different inputs', () => {
      const genFn = (service as any).generateIdempotencyKey.bind(service);
      const key1 = genFn('telebirr', 'TB-REF-123', BigInt(150000));
      const key2 = genFn('telebirr', 'TB-REF-123', BigInt(200000));
      expect(key1).not.toBe(key2);
    });
  });

  describe('PROVIDER_TO_BANK_MAP', () => {
    it('should map telebirr to telebirr', () => {
      expect(PROVIDER_TO_BANK_MAP['telebirr']).toBe('telebirr');
    });

    it('should map cbe_birr to cbe', () => {
      expect(PROVIDER_TO_BANK_MAP['cbe_birr']).toBe('cbe');
    });

    it('should NOT map chapa (it is an aggregator, not CBE)', () => {
      expect(PROVIDER_TO_BANK_MAP['chapa']).toBeUndefined();
    });

    it('should map all 9 Verify.ET providers plus cbe_birr', () => {
      const expectedMappings: Record<string, string> = {
        telebirr: 'telebirr',
        cbe: 'cbe',
        boa: 'boa',
        awash: 'awash',
        dashen: 'dashen',
        siinqee: 'siinqee',
        kaafi_ebirr: 'kaafi_ebirr',
        coopay_ebirr: 'coopay_ebirr',
        mpesa: 'mpesa',
        cbe_birr: 'cbe',
      };

      for (const [provider, bank] of Object.entries(expectedMappings)) {
        expect(PROVIDER_TO_BANK_MAP[provider]).toBe(bank);
      }
    });
  });

  describe('verifyPayment', () => {
    beforeEach(() => {
      process.env.VERIFY_ET_API_KEY = 'test-api-key-123';
    });

    it('should verify a successful Telebirr payment', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          status: 'verified',
          transaction_id: 'vrf_8829304_x',
          data: {
            amount: 150.00,
            sender: 'Natnael Birhanu',
            provider: 'telebirr',
          },
        }),
      } as unknown as Response);

      const result = await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000));

      expect(mockFetch).toHaveBeenCalledWith(
        'https://verify.et/api/verify?waitMs=5000',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': 'test-api-key-123',
            'Idempotency-Key': expect.any(String),
          },
          body: JSON.stringify({ bank: 'telebirr', reference: 'TB-REF-123' }),
        }),
      );
      expect(result.status).toBe('verified');
      expect(result.transaction_id).toBe('vrf_8829304_x');
      expect(result.data.amount).toBe(150.00);
    });

    it('should verify a successful CBE Birr payment', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          status: 'verified',
          transaction_id: 'vrf_cbe_123',
          data: {
            amount: 250.50,
            sender: 'Tigist Alemu',
            provider: 'cbe',
          },
        }),
      } as unknown as Response);

      const result = await service.verifyPayment('cbe_birr', 'CBE-REF-456', BigInt(25050));

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({ bank: 'cbe', reference: 'CBE-REF-456' }),
        }),
      );
      expect(result.status).toBe('verified');
    });

    it('should throw UnauthorizedException when API key is missing', async () => {
      delete process.env.VERIFY_ET_API_KEY;
      await expect(
        service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000)),
      ).rejects.toThrow(
        expect.objectContaining({
          status: 401,
        }),
      );
    });

    it('should throw BadRequestException for unsupported provider', async () => {
      await expect(
        service.verifyPayment('unknown_provider' as any, 'REF-123', BigInt(15000)),
      ).rejects.toThrow(
        expect.objectContaining({
          status: 400,
        }),
      );
    });

    it('should throw BadRequestException when Verify.ET returns error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: jest.fn().mockResolvedValue({
          error: 'Invalid API key',
          message: 'The provided API key is not valid',
        }),
      } as unknown as Response);

      await expect(
        service.verifyPayment('telebirr', 'TB-REF-123', BigInt(15000)),
      ).rejects.toThrow(
        expect.objectContaining({
          status: 401,
        }),
      );
    });

    it('should use custom waitMs when provided', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          status: 'verified',
          transaction_id: 'vrf_123',
          data: { amount: 100.00, sender: 'User', provider: 'telebirr' },
        }),
      } as unknown as Response);

      await service.verifyPayment('telebirr', 'TB-REF-123', BigInt(10000), 3000);

      expect(mockFetch).toHaveBeenCalledWith(
        'https://verify.et/api/verify?waitMs=3000',
        expect.anything(),
      );
    });

    it('should resolve all 9 Verify.ET providers plus cbe_birr cleanly', async () => {
      const expectedMappings: Record<string, string> = {
        telebirr: 'telebirr',
        cbe: 'cbe',
        boa: 'boa',
        awash: 'awash',
        dashen: 'dashen',
        siinqee: 'siinqee',
        kaafi_ebirr: 'kaafi_ebirr',
        coopay_ebirr: 'coopay_ebirr',
        mpesa: 'mpesa',
        cbe_birr: 'cbe',
      };

      for (const [provider, expectedBank] of Object.entries(expectedMappings)) {
        mockFetch.mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: jest.fn().mockResolvedValue({
            status: 'verified',
            transaction_id: `vrf_${provider}_123`,
            data: {
              amount: 100.0,
              sender: 'Test User',
              provider: expectedBank,
            },
          }),
        } as unknown as Response);

        const result = await service.verifyPayment(
          provider,
          `REF-${provider}`,
          BigInt(10000),
        );

        expect(result.status).toBe('verified');
        expect(mockFetch).toHaveBeenLastCalledWith(
          'https://verify.et/api/verify?waitMs=5000',
          expect.objectContaining({
            body: JSON.stringify({ bank: expectedBank, reference: `REF-${provider}` }),
          }),
        );
      }
    });
  });

  describe('crossCheckAmount', () => {
    it('should match when amounts are equal', () => {
      const checkFn = (service as any).crossCheckAmount.bind(service);
      const response = {
        status: 'verified',
        transaction_id: 'vrf_123',
        data: { amount: 150.00, sender: 'User', provider: 'telebirr' },
      };
      const result = checkFn(response, BigInt(15000), BigInt(0));
      expect(result.matched).toBe(true);
      expect(result.verifiedAmountMinor).toBe(BigInt(15000));
      expect(result.differenceMinor).toBe(BigInt(0));
    });

    it('should detect amount mismatch', () => {
      const checkFn = (service as any).crossCheckAmount.bind(service);
      const response = {
        status: 'verified',
        transaction_id: 'vrf_123',
        data: { amount: 200.00, sender: 'User', provider: 'telebirr' },
      };
      const result = checkFn(response, BigInt(15000), BigInt(0));
      expect(result.matched).toBe(false);
      expect(result.verifiedAmountMinor).toBe(BigInt(20000));
      expect(result.differenceMinor).toBe(BigInt(5000));
    });

    it('should allow within tolerance', () => {
      const checkFn = (service as any).crossCheckAmount.bind(service);
      const response = {
        status: 'verified',
        transaction_id: 'vrf_123',
        data: { amount: 150.50, sender: 'User', provider: 'telebirr' },
      };
      const result = checkFn(response, BigInt(15000), BigInt(100));
      expect(result.matched).toBe(true);
      expect(result.differenceMinor).toBe(BigInt(50));
    });
  });
});
