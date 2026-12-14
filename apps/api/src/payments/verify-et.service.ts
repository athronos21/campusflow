import * as crypto from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

/**
 * Verify.ET bank codes.
 * Source: "Ethiopian Bank Verification API Reference" (verify.et), 2026.
 *
 * Note the exact spellings: `kaafiebirr`, `coopayebirr`, and `cbebirr` (CBE
 * Birr is a distinct bank from CBE and requires a phone number).
 */
export const PROVIDER_TO_BANK_MAP: Record<string, string> = {
  telebirr: 'telebirr',
  cbe: 'cbe',
  boa: 'boa',
  awash: 'awash',
  dashen: 'dashen',
  siinqee: 'siinqee',
  kaafi_ebirr: 'kaafiebirr',
  coopay_ebirr: 'coopayebirr',
  mpesa: 'mpesa',
  // CampusFlow alias: CBE Birr (mobile wallet), not CBE receipts.
  cbe_birr: 'cbebirr',
};

/** Banks whose payload requires a phone number. */
const BANKS_REQUIRING_PHONE = new Set(['cbebirr']);

/** Banks that use `transactionNumber` instead of `reference`. */
const BANKS_USING_TRANSACTION_NUMBER = new Set(['telebirr', 'mpesa']);

export interface VerifyEtResultData {
  amount: number;
  currency: string | null;
  sender: string;
  receiver: string | null;
  receiverAccount: string | null;
  referenceNumber: string | null;
  receiptNumber: string | null;
  provider: string;
  errorCode?: string;
  errorMessage?: string;
  settlementAccountMatch?: unknown;
  [key: string]: any;
}

export interface VerifyEtBankResponse {
  status: 'verified' | 'failed' | 'pending' | 'refunded';
  transaction_id: string | null;
  requestId: string | null;
  data: VerifyEtResultData;
  raw?: any;
}

export interface VerifyPaymentOptions {
  /** Required for CBE Birr (`cbebirr`). */
  phone?: string;
  /** Full account number (CBE receiver / BOA sender, per the API reference). */
  accountNumber?: string;
  /** Last 8 digits (CBE) or 5 digits (BOA) of the same account. */
  accountSuffix?: string;
  /** Expected receiver account/phone for settlement matching. */
  settlementAccount?: string;
  /** 1000..15000 ms; defaults to 8000 for Telebirr and 5000 otherwise. */
  waitMs?: number;
}

const DEFAULT_BASE_URL = 'https://verify.et';
const MAX_VERIFY_WAIT_MS = 15_000;

@Injectable()
export class VerifyEtService {
  constructor() {}

  private getApiKey(): string {
    const apiKey = process.env.VERIFY_ET_API_KEY;
    if (!apiKey) {
      throw new UnauthorizedException(
        'VERIFY_ET_API_KEY is not configured. Set it in .env or environment variables.',
      );
    }
    return apiKey;
  }

  private getBaseUrl(): string {
    return (process.env.VERIFY_ET_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  }

  /** Deterministic idempotency key (1..255 chars; replay-safe). */
  private generateIdempotencyKey(provider: string, reference: string, amountMinor: bigint): string {
    const payload = `${provider}:${reference}:${amountMinor}`;
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  private waitMsForBank(bank: string, override?: number): number {
    if (override !== undefined && Number.isFinite(override)) {
      return Math.min(Math.max(Math.trunc(override), 1000), MAX_VERIFY_WAIT_MS);
    }
    // Telebirr may need a second upstream attempt (~5s) before confirming.
    return bank === 'telebirr' ? 8000 : 5000;
  }

  private buildRequestBody(
    bank: string,
    reference: string,
    options: VerifyPaymentOptions,
  ): Record<string, unknown> {
    const body: Record<string, unknown> = { bank };

    if (BANKS_USING_TRANSACTION_NUMBER.has(bank)) {
      body.transactionNumber = reference;
    } else if (bank === 'cbebirr') {
      body.receiptNumber = reference;
      if (options.phone) body.phone = options.phone;
    } else {
      body.reference = reference;
    }

    if (options.accountNumber) body.accountNumber = options.accountNumber;
    if (options.accountSuffix) body.accountSuffix = options.accountSuffix;
    if (options.settlementAccount) body.settlementAccount = options.settlementAccount;

    return body;
  }

  private async parseJson(response: Response): Promise<any> {
    try {
      return await response.json();
    } catch {
      return {};
    }
  }

  private throwGatewayError(status: number, raw: any): never {
    const code = raw?.error?.code ?? raw?.code ?? `HTTP_${status}`;
    const message =
      raw?.error?.message ?? (typeof raw?.error === 'string' ? raw.error : undefined) ?? raw?.message ?? 'Verification failed';

    switch (status) {
      case 401:
        throw new UnauthorizedException(`Verify.ET rejected the API key (${code})`);
      case 402:
        throw new HttpException(`Verify.ET credits exhausted (${code})`, 402);
      case 403:
        throw new ForbiddenException(`Verify.ET permission denied: ${message} (${code})`);
      case 409:
        throw new BadRequestException(`Verify.ET idempotency key conflict (${code})`);
      case 422:
        throw new BadRequestException(`Verify.ET rejected the request: ${message} (${code})`);
      case 429:
        throw new HttpException(`Verify.ET rate limit reached; retry shortly (${code})`, 429);
      case 503:
        throw new HttpException(`Verify.ET is busy; retry shortly (${code})`, 503);
      default:
        throw new BadRequestException(`Verify.ET error ${status}: ${message} (${code})`);
    }
  }

  private isPending(raw: any): boolean {
    const verification = raw?.verification;
    return (
      verification?.status === 'pending' ||
      verification?.processingStatus === 'queued' ||
      verification?.processingStatus === 'running' ||
      raw?.status === 'pending'
    );
  }

  private normalize(
    raw: any,
    bank: string,
    forcedStatus: 'pending' | null = null,
  ): VerifyEtBankResponse {
    const items = Array.isArray(raw?.data)
      ? raw.data
      : raw?.data && typeof raw.data === 'object'
        ? [raw.data]
        : [];
    const item: any = items[0] ?? null;
    const verification = raw?.verification ?? null;

    const itemStatus = String(item?.status ?? '').toLowerCase();
    const verificationStatus = String(verification?.status ?? '').toLowerCase();
    const rawStatus = String(raw?.status ?? '').toLowerCase();

    const verified =
      item?.verified === true ||
      verification?.verified === true ||
      itemStatus === 'success' ||
      verificationStatus === 'success' ||
      rawStatus === 'verified' ||
      rawStatus === 'success';

    const pending =
      forcedStatus === 'pending' ||
      itemStatus === 'pending' ||
      verificationStatus === 'pending' ||
      verification?.processingStatus === 'queued' ||
      verification?.processingStatus === 'running' ||
      rawStatus === 'pending';

    const status: VerifyEtBankResponse['status'] = verified
      ? 'verified'
      : pending
        ? 'pending'
        : itemStatus === 'refunded' || verificationStatus === 'refunded'
          ? 'refunded'
          : 'failed';

    const rawAmount = item?.amount ?? 0;
    const amount =
      typeof rawAmount === 'number'
        ? rawAmount
        : Number(String(rawAmount).replace(/,/g, '')) || 0;

    const errorObj = item?.error ?? raw?.error;
    const errorCode =
      errorObj && typeof errorObj === 'object' ? (errorObj.code ?? undefined) : undefined;
    const errorMessage =
      (errorObj && typeof errorObj === 'object'
        ? errorObj.message
        : typeof errorObj === 'string'
          ? errorObj
          : undefined) ?? raw?.message ?? undefined;

    return {
      status,
      transaction_id: raw?.requestId ?? verification?.requestId ?? item?.requestId ?? null,
      requestId: raw?.requestId ?? verification?.requestId ?? null,
      data: {
        amount,
        currency: item?.currency ?? null,
        sender: item?.senderName ?? item?.sender ?? '',
        receiver: item?.receiverName ?? null,
        receiverAccount: item?.receiverAccount ?? null,
        referenceNumber: item?.referenceNumber ?? null,
        receiptNumber: item?.receiptNumber ?? null,
        provider: item?.bank ?? bank,
        errorCode,
        errorMessage,
        settlementAccountMatch: item?.settlementAccountMatch ?? null,
      },
      raw,
    };
  }

  /**
   * Submit a verification to Verify.ET.
   *
   * The 4th argument accepts either an options object or (for backwards
   * compatibility) a numeric waitMs.
   */
  async verifyPayment(
    provider: string,
    reference: string,
    amountMinor: bigint,
    options: VerifyPaymentOptions | number = {},
  ): Promise<VerifyEtBankResponse> {
    const opts: VerifyPaymentOptions =
      typeof options === 'number' ? { waitMs: options } : options;

    const apiKey = this.getApiKey();
    const bank = PROVIDER_TO_BANK_MAP[provider];
    if (!bank) {
      throw new BadRequestException(`Provider '${provider}' is not supported by Verify.ET`);
    }
    if (BANKS_REQUIRING_PHONE.has(bank) && !opts.phone) {
      throw new BadRequestException(
        `A phone number is required to verify ${provider} payments`,
      );
    }

    const waitMs = this.waitMsForBank(bank, opts.waitMs);
    const idempotencyKey = this.generateIdempotencyKey(provider, reference, amountMinor);
    const body = this.buildRequestBody(bank, reference, opts);
    const url = `${this.getBaseUrl()}/api/verify?waitMs=${waitMs}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(waitMs + 5000),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError' || err?.code === 'ETIMEDOUT') {
        throw new HttpException(`Verify.ET request timed out after ${waitMs}ms`, 504);
      }
      throw new HttpException(`Verify.ET request failed: ${err?.message ?? err}`, 502);
    }

    const raw = await this.parseJson(response);
    if (!response.ok) {
      this.throwGatewayError(response.status, raw);
    }

    if (response.status === 202 || this.isPending(raw)) {
      // Queued. Replaying with the same Idempotency-Key returns the completed
      // result ("a matching retry spends nothing more"), so wait briefly and
      // retry once before reporting pending to the caller.
      const pollAfterMs = Number(raw?.links?.pollAfterMs);
      const delay = Number.isFinite(pollAfterMs)
        ? Math.min(Math.max(pollAfterMs, 500), 3000)
        : 1500;
      await new Promise((resolve) => setTimeout(resolve, delay));

      try {
        const replay = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(waitMs + 5000),
        });
        const replayRaw = await this.parseJson(replay);
        if (replay.ok && !this.isPending(replayRaw)) {
          return this.normalize(replayRaw, bank);
        }
      } catch {
        // Fall through to the pending result below.
      }

      return this.normalize(raw, bank, 'pending');
    }

    return this.normalize(raw, bank);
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
   * Verify.ET returns Birr (e.g. 1500.00); CampusFlow uses minor units.
   */
  crossCheckAmount(
    verifyEtResponse: VerifyEtBankResponse,
    expectedAmountMinor: bigint,
    toleranceMinor: bigint = BigInt(0),
  ): { matched: boolean; verifiedAmountMinor: bigint; differenceMinor: bigint } {
    const verifiedAmountBirr = Number(verifyEtResponse.data?.amount ?? 0);
    const verifiedAmountMinor = BigInt(Math.round(verifiedAmountBirr * 100));

    const differenceMinor =
      verifiedAmountMinor > expectedAmountMinor
        ? verifiedAmountMinor - expectedAmountMinor
        : expectedAmountMinor - verifiedAmountMinor;

    return {
      matched: differenceMinor <= toleranceMinor,
      verifiedAmountMinor,
      differenceMinor,
    };
  }
}