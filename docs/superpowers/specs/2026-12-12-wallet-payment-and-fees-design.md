# Ethiopian Banks Wallet Top-Up & Dual-Fee Checkout Design

**Date:** 2026-12-12
**Scope:** Full-stack (`prisma`, `packages/contracts`, `apps/api`, `apps/web`)
**Status:** Proposed

---

## 1. Intent & Why

Students need to fund their CampusFlow wallet from **any Ethiopian bank or mobile money provider** (verified via Verify.ET) and pay for merchant purchases directly from their wallet, while the platform collects a **configurable fee from both the buyer and the merchant** on every purchase.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **All Ethiopian Banks & Mobile Money Options:** Support all Verify.ET bank/mobile codes in `@campusflow/contracts`, `VerifyEtService`, and the web UI:
   - `telebirr` (Telebirr)
   - `cbe` (Commercial Bank of Ethiopia / CBE Birr)
   - `boa` (Bank of Abyssinia)
   - `awash` (Awash Bank)
   - `dashen` (Dashen Bank)
   - `siinqee` (Siinqee Bank)
   - `kaafi_ebirr` (Kaafi eBirr)
   - `coopay_ebirr` (Coopay eBirr)
   - `mpesa` (M-Pesa Ethiopia)
2. **Student Wallet Top-Up via Verify.ET (`POST /api/v1/wallet/topup/verify`):**
   - Student selects any supported bank/mobile option, transfers funds to CampusFlow's account, and submits `{ provider, reference, amountMinor }`.
   - In `sandbox`/`live` mode (`PAYMENT_GATEWAY_MODE !== 'simulation'`), `VerifyEtService.verifyPayment` confirms the transaction and cross-checks the amount. In `simulation` mode, top-up is credited immediately for local testing.
   - Idempotency: duplicate `(provider, reference)` top-ups are rejected so the same bank receipt cannot credit a wallet twice.
3. **Configurable Dual-Sided Purchase Fee:**
   - Configured via environment variables with sensible defaults:
     - `PURCHASE_BUYER_FEE_BPS` (default `100` = 1.00%)
     - `PURCHASE_MERCHANT_FEE_BPS` (default `100` = 1.00%)
   - `OrdersService.createOrder` computes `feeMinor` (`buyerFee`) and `totalMinor = subtotalMinor + buyerFee` on the `Order`.
   - `merchantFeeMinor` is computed from `subtotalMinor` using `PURCHASE_MERCHANT_FEE_BPS`.
4. **Atomic Wallet Checkout (`POST /api/v1/orders/:id/pay-wallet`):**
   - In a single Prisma `$transaction` with double-entry `LedgerEntry` records:
     - **Debit** student wallet: `subtotalMinor + buyerFeeMinor` (`totalMinor`)
     - **Credit** merchant business wallet: `subtotalMinor - merchantFeeMinor`
     - **Credit** campus `system_fee` wallet: `buyerFeeMinor + merchantFeeMinor`
   - Marks `Order.paymentStatus = 'paid'` and creates a `Payment` record (`provider: 'wallet'`, `status: 'paid'`).
5. **Web UI (`apps/web`):**
   - Add a **Wallet Top-Up** section/modal (on `/orders` and `/profile` or `/wallet`) listing all 9 Ethiopian banks & mobile money options with transfer instructions + receipt reference input.
   - Add **"Pay with CampusFlow Wallet"** checkout button on `/orders` showing subtotal, buyer fee, total, and current wallet balance (with quick link to top up if balance is insufficient).

### Non-Goals
- Database-backed admin fee configuration UI (env config is used in this phase).
- Automated bank payouts/withdrawals from merchant wallets to external bank accounts.
- Updating `apps/mobile` in this pass.

### Anti-Goals
- Allowing the same bank receipt reference to be redeemed more than once.
- Crediting or debiting wallets outside an atomic double-entry `$transaction`.

## 3. Approaches Considered

1. **Approach A (Selected): Env-Configurable Dual Fees + Verify.ET Wallet Top-Up + Atomic Wallet Checkout**
   - Uses `PURCHASE_BUYER_FEE_BPS` and `PURCHASE_MERCHANT_FEE_BPS` env vars, existing `VerifyEtService`, and existing `Wallet` / `LedgerEntry` tables.
   - *Why:* Fast, auditable double-entry accounting, zero extra admin tables.
   - *Trade-off:* Changing fee rates requires updating env config and restarting the API.

2. **Approach B: Database-Stored `FeeConfig` Table + Admin UI**
   - Stores fee rates in PostgreSQL with an admin settings UI.
   - *Trade-off:* Runtime edits without restart, but adds schema/API/UI overhead.

## 4. Technical Design (Builder Calls)

- **Prisma (`prisma/schema.prisma`):**
  - Add `topup_bank` to `TransactionCategory` enum (for all Ethiopian bank/mobile top-ups).
  - Add `merchantFeeMinor BigInt @default(0) @map("merchant_fee_minor")` to `Order` so both `feeMinor` (buyer fee) and `merchantFeeMinor` are persisted on the order record for transparency.
- **Contracts (`packages/contracts/src/wallet.ts` & `payments.ts`):**
  - Export `ETHIOPIAN_PAYMENT_PROVIDERS` / `EthiopianBankProviderSchema` covering all 9 Verify.ET codes (`telebirr`, `cbe`, `boa`, `awash`, `dashen`, `siinqee`, `kaafi_ebirr`, `coopay_ebirr`, `mpesa`) plus legacy aliases `cbe_birr` / `chapa`.
  - Export `VerifyWalletTopupSchema` (`{ provider, reference, amountMinor }`).
- **API (`apps/api`):**
  - `VerifyEtService`: Update `PROVIDER_TO_BANK_MAP` to map all 9 Ethiopian banks/mobile options directly (plus `cbe_birr -> cbe`, `chapa -> cbe`).
  - `WalletService`: Add `verifyAndTopup(userId, dto)` using `VerifyEtService` + idempotency key `topup:${bank}:${reference}` on `WalletTransaction` + double-entry credit to student wallet. Add `payOrderFromWallet(userId, orderId)` performing the atomic 3-way double-entry settlement (student debit, merchant credit, `system_fee` credit).
  - `OrdersService`: Compute `buyerFeeMinor` and `merchantFeeMinor` from `PURCHASE_BUYER_FEE_BPS` and `PURCHASE_MERCHANT_FEE_BPS` in `createOrder`.

## 5. Verification Plan

1. `pnpm exec prisma db push` & `pnpm exec prisma generate`.
2. `pnpm --filter @campusflow/contracts build`.
3. Unit tests (`jest` + `ts-node`) verifying:
   - All 9 Ethiopian bank/mobile providers map in `VerifyEtService`.
   - Dual-fee calculation (`buyerFee` + `merchantFee`) and atomic 3-way wallet settlement (`student debit == merchant credit + system_fee credit`).
   - Duplicate top-up receipt rejection.
4. `pnpm --filter @campusflow/api build` and `pnpm --filter @campusflow/web build`.
5. Live HTTP test against PostgreSQL: top up student wallet -> create order with buyer fee -> pay from wallet -> verify student, merchant, and `system_fee` balances.
