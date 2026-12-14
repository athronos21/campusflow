# Verify.ET integration — implemented contract

**Source:** `Ethiopian Bank Verification API Reference.html` (verify.et, 2026).
The client in `apps/api/src/payments/verify-et.service.ts` was rewritten against
that document on 2026-12-14. This file records what is implemented and where the
remaining provider-dependent behaviour lives.

## Endpoint and auth

- Base URL: `VERIFY_ET_BASE_URL` (default `https://verify.et`)
- `POST /api/verify?waitMs=<n>` with `x-api-key` and `Idempotency-Key`
- API key permissions: `verification:read`, `verification:write`
- `waitMs`: 8000 for Telebirr (it may need a second ~5s upstream attempt),
  5000 for the other banks, clamped to 1000–15000.

## Bank codes (exact spellings)

| CampusFlow provider | Verify.ET `bank` | Identifier field |
|---|---|---|
| `telebirr` | `telebirr` | `transactionNumber` |
| `mpesa` | `mpesa` | `transactionNumber` |
| `cbe` | `cbe` | `reference` (Receipt ID; older FT refs also need `accountNumber` or `accountSuffix`) |
| `cbe_birr` | `cbebirr` | `receiptNumber` + `phone` |
| `boa` | `boa` | `reference` + sender `accountNumber`/`accountSuffix` |
| `awash` | `awash` | `reference` |
| `dashen` | `dashen` | `reference` |
| `siinqee` | `siinqee` | `reference` |
| `kaafi_ebirr` | `kaafiebirr` | `reference` |
| `coopay_ebirr` | `coopayebirr` | `reference` |

`chapa` has no mapping (it is an aggregator, not a bank).

## Flow

1. `WalletService.verifyAndTopup` parses the payload (provider, reference,
   amountMinor, optional phone/account fields).
2. Idempotency: `walletTransaction.idempotencyKey = topup:<provider>:<reference>`
   prevents the same receipt being redeemed twice.
3. `VerifyEtService.verifyPayment` submits the request with a deterministic
   `Idempotency-Key` (sha256 of provider:reference:amountMinor).
4. On **200**, the completed item is normalized.
5. On **202** (queued), the client waits `links.pollAfterMs` and replays the
   same request with the same idempotency key (documented: a matching retry
   spends nothing more). If it is still queued, status `pending` is returned and
   the user is told to resubmit the same reference shortly.
6. Checks before crediting the wallet:
   - `status === 'verified'`
   - `currency === 'ETB'` (when provided)
   - verified amount (Birr) × 100 matches `amountMinor`
   - `senderName` matches the account holder's name
   - optional settlement-account match via `VERIFY_ET_SETTLEMENT_ACCOUNT`
7. Only then is the double-entry top-up written, with an audit row.

## Response parsing

The documented envelope is used:

```json
{ "success": true, "data": [ { "status": "success", "verified": true,
  "amount": 1500, "currency": "ETB", "senderName": "...", "receiverAccount": "..." } ],
  "requestId": "...", "verification": { "status": "success", "verified": true } }
```

`amount` is in Birr (major units), so it is multiplied by 100 before comparison
with CampusFlow minor units. The older flat shape (`{status, transaction_id,
data:{amount, sender}}`) is still accepted so existing fixtures keep working.

## Error mapping

| Verify.ET | CampusFlow |
|---|---|
| 401 | 401 Unauthorized (key rejected) |
| 402 | 402 (credits exhausted) |
| 403 | 403 Forbidden (permission) |
| 409 | 400 (idempotency conflict) |
| 422 | 400 with the provider message and `error.code` |
| 429 | 429 (rate limit) |
| 503 | 503 (queue unavailable) |

## Not implemented

- **Dashboard webhooks** (`verification.completed`, `X-Webhook-Signature:
  sha256=<hex>` over `timestamp + "." + rawBody`, `whsec_` secret, 5 retries).
  The current flow is synchronous with one replay; if the provider stays queued,
  the user retries. If asynchronous completion is wanted, add an endpoint that
  verifies the HMAC and completes the top-up by `requestId`.
- **Receipt image upload** (`multipart/form-data`, image credits).
- **Settlement account registry** (`/api/bank-accounts`); only the one-off
  `settlementAccount` env value is used.

## Tests

`apps/api/test/verify-et.service.spec.ts` covers the bank-code map, request
bodies per bank, Telebirr's 8000ms wait, the 202 replay path, pending results,
error mapping, base-URL override, legacy shape and amount cross-checking.