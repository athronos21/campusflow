import { Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';

/**
 * Verify.ET API response types
 */
export interface VerifyEtBankResponse {
  status: 'verified' | 'failed' | 'refunded';
  transaction_id: string;
  data: {
    amount: number;
    sender: string;
    provider: string;
    [key: string]: any;
  };
}

export interface VerifyEtErrorResponse {
  error: string;
  message?: string;
  statusCode?: number;
}

/**
 * Mapping of CampusFlow payment providers to Verify.ET bank codes.
 * Verify.ET supports: telebirr, cbe, boa, awash, dashen, siinqee, kaafi_ebirr, coopay_ebirr, mpesa
 */
export const PROVIDER_TO_BANK_MAP: Record<string, string> = {
  telebirr: 'telebirr',
  cbe_birr: 'cbe',
  chapa: 'cbe', // Chapa processes via CBE
};

@Injectable()
export class VerifyEtService {
  private readonly baseUrl = 'https://verify.et/api/verify';

  constructor() {}

  /**
   * Get the Verify.ET API key from environment.
   * Throws if not configured (required for production verification).
   */
  private getApiKey(): string {
    const apiKey = process.env.VERIFY_ET_API_KEY;
    if (!apiKey) {
      throw new UnauthorizedException(
        'VERIFY_ET_API_KEY is not configured. Set it in .env or environment variables.',
      );
    }
    return apiKey;
  }

  /**
   * Generate a deterministic idempotency key for a verification request.
   */
  private generateIdempotencyKey(
    provider: string,
    reference: string,
    amountMinor: bigint,
  ): string {
    const payload = `${provider}:${reference}:${amountMinor}`;
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  /**
   * Verify a payment with Verify.ET.
   *
   * Calls the Verify.ET REST API to independently confirm that a payment
   * reference exists and has the expected status before CampusFlow marks it as paid.
   *
   * @param provider - CampusFlow payment provider (telebirr, cbe_birr, chapa)
   * @param reference - The provider reference / receipt ID from the webhook
   * @param amountMinor - Expected amount in minor units (cents) for cross-check
   * @param waitMs - How long Verify.ET should wait for the payment to confirm (max recommended 5000)
   */
  async verifyPayment(
    provider: string,
    reference: string,
    amountMinor: bigint,
    waitMs: number = 5000,
  ): Promise<VerifyEtBankResponse> {
    const apiKey = this.getApiKey();
    const bank = PROVIDER_TO_BANK_MAP[provider];

    if (!bank) {
      throw new BadRequestException(
        `Provider '${provider}' is not supported by Verify.ET`,
      );
    }

    const idempotencyKey = this.generateIdempotencyKey(
      provider,
      reference,
      amountMinor,
    );

    const url = `${this.baseUrl}?waitMs=${waitMs}`;
    const body = JSON.stringify({ bank, reference });

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'Idempotency-Key': idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(waitMs + 2000), // Add buffer beyond waitMs
      });
    } catch (err: any) {
      if (err.name === 'TimeoutError' || err.code === 'ETIMEDOUT') {
        throw new BadRequestException(
          `Verify.ET request timed out after ${waitMs}ms`,
        );
      }
      throw new BadRequestException(
        `Verify.ET request failed: ${err?.message ?? err}`,
      );
    }

    if (!response.ok) {
      let errorBody: VerifyEtErrorResponse = { error: 'Unknown error' };
      try {
        errorBody = (await response.json()) as VerifyEtErrorResponse;
      } catch {}

      throw new UnauthorizedException(
        `Verify.ET returned ${response.status}: ${errorBody.error ?? errorBody.message ?? 'Verification failed'}`,
      );
    }

    const result: VerifyEtBankResponse = (await response.json()) as VerifyEtBankResponse;
    return result;
  }

  /**
   * Cross-check the Verify.ET response against the expected payment amount.
   * Verify.ET returns amounts in decimal Birr (e.g. 1500.00), CampusFlow uses minor units (cents).
   */
  crossCheckAmount(
    verifyEtResponse: VerifyEtBankResponse,
    expectedAmountMinor: bigint,
    toleranceMinor: bigint = BigInt(0),
  ): { matched: boolean; verifiedAmountMinor: bigint; differenceMinor: bigint } {
    // Verify.ET returns amount in decimal Birr (e.g. 1500.00 ETB)
    // Convert to minor units: 1500.00 * 100 = 150000 cents
    const verifiedAmountBirr = verifyEtResponse.data.amount;
    const verifiedAmountMinor = BigInt(Math.round(verifiedAmountBirr * 100));

    const differenceMinor =
      verifiedAmountMinor > expectedAmountMinor
        ? verifiedAmountMinor - expectedAmountMinor
        : expectedAmountMinor - verifiedAmountMinor;

    const matched = differenceMinor <= toleranceMinor;

    return {
      matched,
      verifiedAmountMinor,
      differenceMinor,
    };
  }
}
