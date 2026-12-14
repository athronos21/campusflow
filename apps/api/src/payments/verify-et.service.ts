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
  cbe: 'cbe',
  boa: 'boa',
  awash: 'awash',
  dashen: 'dashen',
  siinqee: 'siinqee',
  kaafi_ebirr: 'kaafi_ebirr',
  coopay_ebirr: 'coopay_ebirr',
  mpesa: 'mpesa',
  cbe_birr: 'cbe',
  // NOTE: 'chapa' intentionally has no Verify.ET mapping. Chapa is a payment
  // aggregator, not CBE; the old `chapa: 'cbe'` mapping could "verify" a Chapa
  // reference against an unrelated CBE receipt.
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
      } catch {
        // Non-JSON error body: fall back to the generic message.
      }

      throw new UnauthorizedException(
        `Verify.ET returned ${response.status}: ${errorBody.error ?? errorBody.message ?? 'Verification failed'}`,
      );
    }

    const raw: any = await response.json();

    // Support both legacy/mocked flat shape and live Verify.ET array/verification shape
    if (typeof raw?.status === 'string' && raw?.data && !Array.isArray(raw.data)) {
      return raw as VerifyEtBankResponse;
    }

    const entry = Array.isArray(raw?.data)
      ? raw.data[0]
      : (raw?.verification?.result ?? raw?.data ?? {});
    const rawStatus: string =
      raw?.verification?.status ?? entry?.status ?? (raw?.success ? 'verified' : 'failed');
    const isVerified =
      raw?.verification?.verified === true ||
      entry?.verified === true ||
      rawStatus === 'verified' ||
      rawStatus === 'success';

    const normalizedStatus: VerifyEtBankResponse['status'] = isVerified
      ? 'verified'
      : rawStatus === 'refunded'
      ? 'refunded'
      : 'failed';

    return {
      status: normalizedStatus,
      transaction_id: raw?.requestId ?? entry?.receiptNumber ?? reference,
      data: {
        // Spread the raw entry first so the normalized fields below always win
        // (previously `...entry` could override the converted amount).
        ...entry,
        amount: Number(entry?.amount ?? entry?.settledAmount ?? 0),
        sender: entry?.sender ?? entry?.payer ?? entry?.senderName ?? entry?.payerName ?? '',
        provider: entry?.bank ?? bank,
        errorMessage: raw?.message ?? raw?.error?.message ?? rawStatus,
      },
    };
  }

  /**
   * Verify that the bank/mobile sender full name matches the CampusFlow user's displayName.
   * Handles Ethiopian bank formatting differences (case, extra spaces, middle/grandfather name).
   */
  verifySenderFullNameMatch(
    senderName: string | undefined | null,
    userFullName: string,
  ): { matched: boolean; senderName: string } {
    const cleanSender = (senderName || '').trim();
    const tokenize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2);

    const senderTokens = tokenize(cleanSender);
    const userTokens = tokenize(userFullName);

    if (senderTokens.length === 0 || userTokens.length === 0) {
      return { matched: false, senderName: cleanSender };
    }

    const senderSet = new Set(senderTokens);
    const userSet = new Set(userTokens);

    const allUserTokensInSender = userTokens.every((t) => senderSet.has(t));
    const allSenderTokensInUser =
      senderTokens.length >= 2 && senderTokens.every((t) => userSet.has(t));

    return {
      matched: allUserTokensInSender || allSenderTokensInUser,
      senderName: cleanSender,
    };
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
