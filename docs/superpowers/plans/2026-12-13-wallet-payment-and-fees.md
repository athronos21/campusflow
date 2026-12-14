# Ethiopian Banks Wallet Top-Up & Dual-Fee Checkout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable students to top up their CampusFlow wallet from all 9 Ethiopian banks/mobile money options via Verify.ET and pay for merchant orders directly from their wallet with a configurable dual-sided purchase fee (buyer + merchant).

**Architecture:** Expand `VerifyEtService` and `@campusflow/contracts` to support all 9 Verify.ET Ethiopian bank/mobile providers (`telebirr`, `cbe`, `boa`, `awash`, `dashen`, `siinqee`, `kaafi_ebirr`, `coopay_ebirr`, `mpesa`). Add `merchantFeeMinor` to `Order` and `topup_bank` to `TransactionCategory` in Prisma, compute configurable `PURCHASE_BUYER_FEE_BPS` and `PURCHASE_MERCHANT_FEE_BPS` in `OrdersService.createOrder`, and implement atomic double-entry `verifyAndTopup` (`POST /wallet/topup/verify`) and `payOrderFromWallet` (`POST /orders/:id/pay-wallet`) in `WalletService`. Wire both into `apps/web` (`/profile` wallet top-up + `/orders` wallet checkout).

**Tech Stack:** Prisma (PostgreSQL), Zod (`@campusflow/contracts`), NestJS (`apps/api`), Next.js App Router + Tailwind CSS (`apps/web`), Jest (`apps/api/test/*.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-12-12-wallet-payment-and-fees-design.md`

## Global Constraints

- Supported Verify.ET providers: `telebirr`, `cbe`, `boa`, `awash`, `dashen`, `siinqee`, `kaafi_ebirr`, `coopay_ebirr`, `mpesa` (plus legacy aliases `cbe_birr`, `chapa` mapped to `cbe`).
- Configurable fee env vars: `PURCHASE_BUYER_FEE_BPS` (default `100` = 1%) and `PURCHASE_MERCHANT_FEE_BPS` (default `100` = 1%).
- `WalletService.verifyAndTopup` must prevent duplicate `(provider, reference)` top-ups via `idempotencyKey = "topup:<bank>:<reference>"`.
- `WalletService.payOrderFromWallet` must execute in a single Prisma `$transaction` with double-entry `LedgerEntry` records where `studentDebit == merchantCredit + systemFeeCredit`.

## Review Focus

- `VerifyEtService` called in `simulation` vs `live`/`sandbox` mode -> `simulation` skips external Verify.ET HTTP call for local dev/testing; `live`/`sandbox` requires `VERIFY_ET_API_KEY` and cross-checks amount.
- Duplicate bank receipt submitted twice to `POST /wallet/topup/verify` -> second request must fail (`BadRequestException`) and never double-credit.
- Insufficient wallet balance on `POST /orders/:id/pay-wallet` -> must reject cleanly without modifying order or wallet balances.
- Order already paid -> `payOrderFromWallet` must reject cleanly (idempotent/error).
- `OrdersService.createOrder` -> `totalMinor` must equal `subtotalMinor + feeMinor` (`buyerFeeMinor`), and `merchantFeeMinor` must be persisted.

---

### Task 1: Schema, Contracts & Verify.ET All-Banks Support

**Files:**
- Modify: `prisma/schema.prisma:158-170,334-356`
- Modify: `packages/contracts/src/wallet.ts:17-84`
- Modify: `apps/api/src/payments/verify-et.service.ts:24-35`
- Test: `apps/api/test/verify-et.service.spec.ts`

**Interfaces:**
- Produces:
  - `Order.merchantFeeMinor: bigint` and `TransactionCategory.topup_bank` in Prisma
  - `ETHIOPIAN_PAYMENT_PROVIDERS` and `EthiopianBankProviderSchema` in `@campusflow/contracts`
  - `VerifyWalletTopupSchema` & `VerifyWalletTopupDto` (`{ provider, reference, amountMinor }`)
  - `PROVIDER_TO_BANK_MAP` in `VerifyEtService` supporting all 9 Verify.ET codes + aliases

- [ ] **Step 1: Add failing test in `apps/api/test/verify-et.service.spec.ts` for all 9 Ethiopian bank providers**

Verify `PROVIDER_TO_BANK_MAP` maps `telebirr`, `cbe`, `boa`, `awash`, `dashen`, `siinqee`, `kaafi_ebirr`, `coopay_ebirr`, `mpesa`, `cbe_birr`, and `chapa`.

- [ ] **Step 2: Run Jest on `verify-et.service.spec.ts` to verify failure**

Run: `pnpm --filter @campusflow/api exec jest test/verify-et.service.spec.ts`

- [ ] **Step 3: Update `prisma/schema.prisma`, `packages/contracts/src/wallet.ts`, and `apps/api/src/payments/verify-et.service.ts`**

1. In `prisma/schema.prisma`:
   - Add `topup_bank` to `enum TransactionCategory`.
   - Add `merchantFeeMinor BigInt @default(0) @map("merchant_fee_minor")` to `model Order`.
2. In `packages/contracts/src/wallet.ts`:
   - Add `topup_bank` to `TransactionCategorySchema`.
   - Export `ETHIOPIAN_PAYMENT_PROVIDERS` array of `{ id, label, type: 'mobile' | 'bank', instructions }` for all 9 providers (`telebirr`, `cbe`, `boa`, `awash`, `dashen`, `siinqee`, `kaafi_ebirr`, `coopay_ebirr`, `mpesa`).
   - Export `EthiopianBankProviderSchema` and `VerifyWalletTopupSchema = z.object({ provider: EthiopianBankProviderSchema, reference: z.string().trim().min(4).max(100), amountMinor: PositiveMinorUnitSchema })` + `VerifyWalletTopupDto`.
3. In `apps/api/src/payments/verify-et.service.ts`:
   - Expand `PROVIDER_TO_BANK_MAP` with all 9 Verify.ET codes + `cbe_birr -> cbe`, `chapa -> cbe`.
4. Run `pnpm exec prisma db push --skip-generate`, `pnpm exec prisma generate`, `pnpm --filter @campusflow/contracts build`.

- [ ] **Step 4: Run Jest to verify `verify-et.service.spec.ts` passes**

Run: `pnpm --filter @campusflow/api exec jest test/verify-et.service.spec.ts`
Expected: PASS

---

### Task 2: Dual-Sided Configurable Purchase Fees (`OrdersService`)

**Files:**
- Create: `apps/api/src/common/utils/fees.ts`
- Modify: `apps/api/src/orders/orders.service.ts:50-115`
- Test: `apps/api/test/orders.service.spec.ts`

**Interfaces:**
- Produces:
  - `calculatePurchaseFees(subtotalMinor: bigint): { buyerFeeMinor: bigint; merchantFeeMinor: bigint; totalMinor: bigint }`
  - `OrdersService.createOrder` persisting `feeMinor: buyerFeeMinor`, `merchantFeeMinor`, `totalMinor`

- [ ] **Step 1: Add failing test in `apps/api/test/orders.service.spec.ts`**

Test `calculatePurchaseFees(10000n)` with `PURCHASE_BUYER_FEE_BPS=150` (1.5% -> `150n`) and `PURCHASE_MERCHANT_FEE_BPS=200` (2.0% -> `200n`) produces `{ buyerFeeMinor: 150n, merchantFeeMinor: 200n, totalMinor: 10150n }`, and `OrdersService.createOrder` persists `feeMinor` and `merchantFeeMinor`.

- [ ] **Step 2: Run Jest on `orders.service.spec.ts` to verify failure**

Run: `pnpm --filter @campusflow/api exec jest test/orders.service.spec.ts`

- [ ] **Step 3: Create `apps/api/src/common/utils/fees.ts` and wire into `OrdersService.createOrder`**

1. `getFeeBps(envKey, fallback)` reads `Number(process.env[envKey] ?? fallback)` clamped to `[0, 2500]`.
2. `calculatePurchaseFees(subtotalMinor: bigint)` computes `(subtotalMinor * BigInt(bps)) / 10000n`.
3. `OrdersService.createOrder` passes `feeMinor: buyerFeeMinor`, `merchantFeeMinor`, `totalMinor` to `prisma.order.create`.

- [ ] **Step 4: Run Jest on `orders.service.spec.ts` to verify pass**

Run: `pnpm --filter @campusflow/api exec jest test/orders.service.spec.ts`
Expected: PASS

---

### Task 3: Wallet Verify-TopUp & Atomic Wallet Order Checkout (`WalletModule` & `OrdersController`)

**Files:**
- Modify: `apps/api/src/wallet/wallet.module.ts`
- Modify: `apps/api/src/wallet/wallet.service.ts`
- Modify: `apps/api/src/wallet/wallet.controller.ts`
- Modify: `apps/api/src/orders/orders.controller.ts`
- Modify: `apps/api/src/orders/orders.module.ts`
- Test: `apps/api/test/wallet.service.spec.ts`

**Interfaces:**
- Consumes: `VerifyEtService`, `calculatePurchaseFees`
- Produces:
  - `WalletService.verifyAndTopup(userId: string, dto: VerifyWalletTopupDto)`
  - `WalletService.payOrderFromWallet(userId: string, orderId: string)`
  - `POST /api/v1/wallet/topup/verify`
  - `POST /api/v1/orders/:id/pay-wallet`

- [ ] **Step 1: Add failing tests in `apps/api/test/wallet.service.spec.ts`**

Test:
1. `verifyAndTopup` credits student wallet in simulation mode and rejects duplicate `(provider, reference)` (`BadRequestException`).
2. `payOrderFromWallet` atomically debits `subtotal + buyerFee` from student wallet, credits `subtotal - merchantFee` to merchant wallet, credits `buyerFee + merchantFee` to `system_fee` wallet, and marks order `paid`.
3. `payOrderFromWallet` throws `BadRequestException('Insufficient wallet balance')` when student balance < `totalMinor`.

- [ ] **Step 2: Run Jest on `wallet.service.spec.ts` to verify failure**

Run: `pnpm --filter @campusflow/api exec jest test/wallet.service.spec.ts`

- [ ] **Step 3: Implement `verifyAndTopup`, `payOrderFromWallet`, and controller endpoints**

1. Import `VerifyEtService` in `WalletModule` (or `PaymentsModule`) and `WalletModule` in `OrdersModule`.
2. In `WalletService.verifyAndTopup(userId, dto)`:
   - Validate with `VerifyWalletTopupSchema.safeParse(dto)`.
   - Resolve bank code via `PROVIDER_TO_BANK_MAP[parsed.provider]`.
   - Build `idempotencyKey = "topup:${bank}:${parsed.reference}"` and check existing `WalletTransaction` with that `idempotencyKey`.
   - If `PAYMENT_GATEWAY_MODE !== 'simulation'`, call `verifyEt.verifyPayment(parsed.provider, parsed.reference, amountMinor)` and `crossCheckAmount`.
   - In `$transaction`: ensure student wallet exists, increment `balanceMinor`, create `WalletTransaction` (`category: 'topup_bank'`, `state: 'succeeded'`, `idempotencyKey`) and `LedgerEntry` (`credit`).
3. In `WalletService.payOrderFromWallet(userId, orderId)`:
   - In `$transaction`: load order (`include: { business: true }`), check ownership (`customerId === userId`) and `paymentStatus !== 'paid'`.
   - Compute `buyerFee = order.feeMinor`, `merchantFee = order.merchantFeeMinor` (or fallback `calculatePurchaseFees(order.subtotalMinor).merchantFeeMinor` if 0 and env bps > 0), `totalDebit = order.totalMinor`, `merchantCredit = order.subtotalMinor - merchantFee`, `platformFeeCredit = buyerFee + merchantFee`.
   - Verify student wallet `balanceMinor >= totalDebit`, ensure merchant wallet (`walletType: 'merchant'`, `businessId: business.id`, `userId: business.ownerId` or find by `businessId`) and `system_fee` wallet (`walletType: 'system_fee'`, `campusId: order.campusId`) exist.
   - Update all 3 wallet balances and create 1 `WalletTransaction` (`category: 'merchant_payment'`) + 3 `LedgerEntry` rows (student `debit`, merchant `credit`, system_fee `credit`), update `Order.paymentStatus = 'paid'`, and create `Payment` (`provider: 'wallet'`, `status: 'paid'`).
4. Add `POST /wallet/topup/verify` on `WalletController` and `POST /orders/:id/pay-wallet` on `OrdersController`.

- [ ] **Step 4: Run Jest on `wallet.service.spec.ts` and full API build/test**

Run: `pnpm --filter @campusflow/api test` and `pnpm --filter @campusflow/api build`
Expected: PASS

---

### Task 4: Web UI — All Ethiopian Banks Wallet Top-Up & Wallet Checkout (`/profile` & `/orders`)

**Files:**
- Modify: `apps/web/app/profile/page.tsx` (or add a reusable `WalletTopupDialog` component in `apps/web/components/commerce/wallet-topup-dialog.tsx`)
- Modify: `apps/web/app/orders/page.tsx`

**Interfaces:**
- Consumes: `ETHIOPIAN_PAYMENT_PROVIDERS` from `@campusflow/contracts`, `GET /wallet/me`, `POST /wallet/topup/verify`, `POST /orders/:id/pay-wallet`

- [ ] **Step 1: Create `apps/web/components/commerce/wallet-topup-dialog.tsx`**

Modal allowing the student to:
1. Pick any of the 9 Ethiopian banks/mobile options (`ETHIOPIAN_PAYMENT_PROVIDERS`) grouped or clearly badged (`Mobile Money` / `Bank Transfer`).
2. View transfer instructions for the selected provider.
3. Enter `Amount (ETB)` and `Bank / Transaction Reference ID`.
4. Submit to `POST /wallet/topup/verify`, show toast with updated balance, and invoke `onSuccess()` callback.

- [ ] **Step 2: Wire `WalletTopupDialog` into `apps/web/app/profile/page.tsx` and `apps/web/app/orders/page.tsx`**

1. On `/profile`: show current CampusFlow Wallet balance + **"Top Up Wallet"** button opening `WalletTopupDialog`.
2. On `/orders`:
   - Fetch `/wallet/me` balance for the logged-in student.
   - Display order breakdown (`subtotalMinor`, `feeMinor` buyer fee, `totalMinor`) when unpaid.
   - Add **"Pay from Wallet"** primary button (`POST /orders/:id/pay-wallet`) + **"Top Up Wallet"** button (opening `WalletTopupDialog`) if balance is low or student wants to add funds first.
   - Keep existing bank/mobile payment options as secondary options.

- [ ] **Step 3: Run full verification**

Run:
- `pnpm --filter @campusflow/contracts build`
- `pnpm --filter @campusflow/api exec jest --config jest.config.js`
- `pnpm --filter @campusflow/api build`
- `pnpm --filter @campusflow/web build`
Expected: All pass with 0 errors.
