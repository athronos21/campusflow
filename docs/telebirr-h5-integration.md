# Telebirr H5 integration — status and go-live checklist

**Status (2026-12-14): scaffolded, not verified against Ethio Telecom.** The
repository contains only sandbox placeholder values; no merchant private key,
no Telebirr public key, and no copy of the signed merchant integration
document. `PAYMENT_GATEWAY_MODE=live` therefore fails closed at startup.

What is implemented:

- `apps/api/src/payments/providers/telebirr-crypto.ts`
  - canonical string construction (alphabetical `k=v&…`, excluding `sign`/`sign_type`/empties)
  - RSA-SHA256 signing with the merchant private key
  - RSA-SHA256 verification with the Telebirr public key
- `apps/api/src/payments/providers/telebirr-h5.provider.ts`
  - env-driven configuration + "which values are missing" reporting
  - signed pre-order parameter builder (`buildCheckout`)
  - callback verification over the **raw provider payload** (`verifyCallback`)
  - all provider-specific names/paths isolated in `TELEBIRR_H5`
- `PaymentsService`
  - live mode: `initializePayment` builds a real signed H5 request and returns
    `submissionUrl` + `checkoutParams`; never fabricates a checkout URL
  - live mode: `handleWebhook` requires `payload` and verifies the RSA signature
    over it; rejects anything else
  - live mode without configuration throws instead of silently degrading
  - sandbox/simulation behavior is unchanged
- Startup validation (`main.ts`): live mode requires the full Telebirr config;
  sandbox keeps requiring the HMAC keys.
- Tests: `apps/api/test/telebirr-h5.spec.ts` covers canonicalization, RSA
  round-trip, tamper rejection, config reporting, and that live mode rejects
  unsigned/wrongly-signed webhooks and unconfigured initialization.

## What must be confirmed against the merchant document

These are marked `TODO(provider-spec)` in `telebirr-h5.provider.ts`:

1. **Pre-order endpoint** — currently `/payment/v1/merchant/preOrder`.
2. **Field names/casing** — Ethio Telecom docs have used both `appid` and
   `appId`; the map is in `TELEBIRR_H5.fields`.
3. **Response shape** — does pre-order return `toPayUrl`, a redirect, or a form?
   The API currently returns the submission URL + signed params for the client
   to use.
4. **Canonicalization** — confirm sorting, separator, and whether numeric
   amounts are excluded from the signature.
5. **Callback payload** — field names and status values, and whether the
   signature covers the JSON body or form fields.
6. **Amount units** — confirm decimal Birr (e.g. `125.00`) vs minor units.
7. **`timeoutExpress` semantics** — currently sent as `30` (minutes assumed).

## Credentials required

Set these in the API environment (and `docker-compose.prod.yml`):

| Variable | Description |
|---|---|
| `PAYMENT_GATEWAY_MODE` | `live` in production |
| `TELEBIRR_API_BASE_URL` | API host from the merchant document (no trailing slash) |
| `TELEBIRR_APP_ID` | Merchant app id |
| `TELEBIRR_SHORT_CODE` | Merchant short code |
| `TELEBIRR_MERCHANT_PRIVATE_KEY` | RSA private key (PEM) for signing pre-orders |
| `TELEBIRR_PUBLIC_KEY` | Ethio Telecom public key (PEM) for callback verification |
| `TELEBIRR_NOTIFY_URL` | Public webhook URL (`https://<api>/api/v1/payments/webhook`) |
| `TELEBIRR_RETURN_URL` | Where the H5 page returns the student |
| `VERIFY_ET_API_KEY` | Independent verification (already required in production) |

## Go-live sequence

1. Obtain the merchant document + keys; fill the values above in staging.
2. Confirm/correct the numbered items in `telebirr-h5.provider.ts`; run
   `pnpm --filter @campusflow/api test` (the RSA/canonicalization tests will
   catch mechanical regressions).
3. Sandbox round-trip: initialize a payment, complete it, capture the real
   callback payload, and add it as a fixture test.
4. Verify the callback maps correctly: `providerReference`, amount, and status
   must match the stored payment before it is marked paid.
5. Only then set `PAYMENT_GATEWAY_MODE=live` in production.

## Known gaps

- **CBE Birr live auto-confirmation** is not implemented; use the reference +
  Verify.ET wallet top-up flow for CBE.
- **Refunds through Telebirr** are not implemented; wallet-funded order refunds
  are handled internally, gateway refunds must be issued in the merchant portal.
- **Provider payload → internal payment mapping**: `handleWebhook` now derives
  `providerReference` and `status` from the **verified** payload and rejects any
  mismatch with the request (a signed payload for one payment cannot be replayed
  for another). The field names and status values in `TELEBIRR_CALLBACK` still
  need confirmation against the merchant document, and the amount should be
  cross-checked once the real unit (decimal Birr vs minor units) is known.