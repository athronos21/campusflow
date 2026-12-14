import { randomBytes } from 'crypto';
import {
  buildCanonicalString,
  signWithPrivateKey,
  verifyWithPublicKey,
} from './telebirr-crypto';

/**
 * Telebirr H5 / web checkout adapter.
 *
 * STATUS: structure only. The sandbox placeholders in `.env.example` are not
 * real merchant credentials, and the repo contains no copy of the signed
 * merchant integration document. The following are therefore UNCONFIRMED and
 * isolated in constants below:
 *
 *   - the pre-order endpoint path
 *   - the exact parameter names/casing (Ethio Telecom's docs have used both
 *     `appid` and `appId` spellings across versions)
 *   - whether the response returns a `toPayUrl` or a form to submit
 *   - the callback field names and status values
 *
 * Do not enable `PAYMENT_GATEWAY_MODE=live` until each item above has been
 * checked against the merchant document and the sandbox round-trip passes.
 */
export const TELEBIRR_H5 = {
  /** TODO(provider-spec): confirm against the merchant integration document. */
  preOrderPath: '/payment/v1/merchant/preOrder',
  fields: {
    appId: 'appid',
    shortCode: 'shortcode',
    outTradeNo: 'outTradeNo',
    subject: 'subject',
    totalAmount: 'totalAmount',
    notifyUrl: 'notify_url',
    returnUrl: 'return_url',
    timestamp: 'timestamp',
    nonce: 'nonce',
    timeoutExpress: 'timeoutExpress',
    sign: 'sign',
    signType: 'sign_type',
  },
  signType: 'SHA256WithRSA',
} as const;

/**
 * Callback field names and status values.
 * TODO(provider-spec): confirm against the merchant integration document.
 */
export const TELEBIRR_CALLBACK = {
  outTradeNo: 'out_trade_no',
  tradeStatus: 'trade_status',
  totalAmount: 'total_amount',
  successStatuses: ['SUCCESS', 'PAY_SUCCESS', 'TRADE_SUCCESS'],
  failedStatuses: ['FAIL', 'FAILED', 'TRADE_FAILED', 'CLOSED'],
  refundedStatuses: ['REFUND', 'REFUNDED', 'TRADE_REFUNDED'],
} as const;

export type CallbackStatus = 'succeeded' | 'failed' | 'refunded';

export interface TelebirrCallback {
  providerReference: string;
  status: CallbackStatus;
  totalAmount: string | null;
}

export interface TelebirrH5Config {
  apiBaseUrl: string;
  appId: string;
  shortCode: string;
  merchantPrivateKey: string;
  telebirrPublicKey: string;
  notifyUrl: string;
  returnUrl: string;
}

export class TelebirrNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(
      `Telebirr live mode is not configured. Missing: ${missing.join(', ')}. ` +
        'Set the Telebirr merchant credentials before enabling live payments.',
    );
    this.name = 'TelebirrNotConfiguredError';
  }
}

export interface TelebirrCheckoutInput {
  outTradeNo: string;
  totalAmount: string; // decimal Birr string, e.g. "125.00"
  subject: string;
  timeoutExpress?: string;
  timestamp?: string;
  nonce?: string;
}

export interface TelebirrCheckout {
  /** Endpoint the signed parameters must be submitted to. */
  submissionUrl: string;
  /** Signed form fields (including sign and sign_type). */
  params: Record<string, string>;
  signature: string;
}

/** Read the adapter configuration from the environment. */
export function readTelebirrConfig(env: NodeJS.ProcessEnv = process.env): Partial<TelebirrH5Config> {
  return {
    apiBaseUrl: env.TELEBIRR_API_BASE_URL?.trim(),
    appId: env.TELEBIRR_APP_ID?.trim(),
    shortCode: env.TELEBIRR_SHORT_CODE?.trim(),
    merchantPrivateKey: env.TELEBIRR_MERCHANT_PRIVATE_KEY?.trim(),
    telebirrPublicKey: env.TELEBIRR_PUBLIC_KEY?.trim(),
    notifyUrl: env.TELEBIRR_NOTIFY_URL?.trim(),
    returnUrl: env.TELEBIRR_RETURN_URL?.trim(),
  };
}

export function missingTelebirrConfig(config: Partial<TelebirrH5Config>): string[] {
  const required: Array<keyof TelebirrH5Config> = [
    'apiBaseUrl',
    'appId',
    'shortCode',
    'merchantPrivateKey',
    'telebirrPublicKey',
    'notifyUrl',
  ];
  return required.filter((key) => !config[key]);
}

export class TelebirrH5Provider {
  private readonly config: Partial<TelebirrH5Config>;

  constructor(config: Partial<TelebirrH5Config> = readTelebirrConfig()) {
    this.config = config;
  }

  isConfigured(): boolean {
    return missingTelebirrConfig(this.config).length === 0;
  }

  private requireConfig(): TelebirrH5Config {
    const missing = missingTelebirrConfig(this.config);
    if (missing.length > 0) {
      throw new TelebirrNotConfiguredError(missing);
    }
    return this.config as TelebirrH5Config;
  }

  /**
   * Build a signed pre-order request. The caller submits `params` to
   * `submissionUrl`; the provider responds with a `toPayUrl` (or equivalent).
   */
  buildCheckout(input: TelebirrCheckoutInput): TelebirrCheckout {
    const config = this.requireConfig();
    const f = TELEBIRR_H5.fields;

    const params: Record<string, string> = {
      [f.appId]: config.appId,
      [f.shortCode]: config.shortCode,
      [f.outTradeNo]: input.outTradeNo,
      [f.subject]: input.subject,
      [f.totalAmount]: input.totalAmount,
      [f.notifyUrl]: config.notifyUrl,
      [f.returnUrl]: config.returnUrl ?? '',
      [f.timestamp]: input.timestamp ?? Date.now().toString(),
      [f.nonce]: input.nonce ?? randomBytes(16).toString('hex'),
      [f.timeoutExpress]: input.timeoutExpress ?? '30',
    };

    const canonical = buildCanonicalString(params);
    const signature = signWithPrivateKey(canonical, config.merchantPrivateKey);

    return {
      submissionUrl: `${config.apiBaseUrl.replace(/\/$/, '')}${TELEBIRR_H5.preOrderPath}`,
      params: {
        ...params,
        [f.sign]: signature,
        [f.signType]: TELEBIRR_H5.signType,
      },
      signature,
    };
  }

  /**
   * Map a verified Telebirr callback payload to the internal fields.
   *
   * Lives next to `verifyCallback` because these values MUST be taken from the
   * signed payload — trusting the surrounding request is a substitution risk
   * (a valid signature for one payment would authorise another).
   *
   * Returns null for an unrecognised payload/status so the caller can fail
   * closed. TODO(provider-spec): confirm the real status values.
   */
  extractCallback(payload: Record<string, unknown>): TelebirrCallback | null {
    if (!payload || typeof payload !== 'object') return null;

    const rawReference = payload[TELEBIRR_CALLBACK.outTradeNo];
    if (rawReference === undefined || rawReference === null) return null;
    const providerReference = String(rawReference).trim();
    if (!providerReference) return null;

    const rawStatus = payload[TELEBIRR_CALLBACK.tradeStatus];
    const status = String(rawStatus ?? '')
      .trim()
      .toUpperCase();
    if (!status) return null;

    let mapped: CallbackStatus;
    if ((TELEBIRR_CALLBACK.successStatuses as readonly string[]).includes(status)) {
      mapped = 'succeeded';
    } else if ((TELEBIRR_CALLBACK.failedStatuses as readonly string[]).includes(status)) {
      mapped = 'failed';
    } else if ((TELEBIRR_CALLBACK.refundedStatuses as readonly string[]).includes(status)) {
      mapped = 'refunded';
    } else {
      return null;
    }

    const rawAmount = payload[TELEBIRR_CALLBACK.totalAmount];
    return {
      providerReference,
      status: mapped,
      totalAmount:
        rawAmount === undefined || rawAmount === null ? null : String(rawAmount).trim(),
    };
  }

  /**
   * Verify a callback signature against the exact provider payload.
   * The payload must contain the provider's own signed fields (not a
   * re-constructed subset) or verification is meaningless.
   */
  verifyCallback(payload: Record<string, unknown>, signature: string | undefined): boolean {
    const config = this.config;
    if (!config.telebirrPublicKey) return false;
    if (!signature) return false;
    if (!payload || Object.keys(payload).length === 0) return false;

    const canonical = buildCanonicalString(payload);
    return verifyWithPublicKey(canonical, signature, config.telebirrPublicKey);
  }
}