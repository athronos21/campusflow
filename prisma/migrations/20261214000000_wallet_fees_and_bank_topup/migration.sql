-- Wallet top-up via Ethiopian banks (Verify.ET) + configurable dual-sided purchase fees.
-- Backs docs/superpowers/plans/2026-12-13-wallet-payment-and-fees.md:
--   * TransactionCategory.topup_bank  -> WalletService.verifyAndTopup
--   * Order.merchantFeeMinor          -> OrdersService.createOrder / WalletService.payOrderFromWallet

-- AlterEnum
ALTER TYPE "TransactionCategory" ADD VALUE 'topup_bank' BEFORE 'p2p_transfer';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "merchant_fee_minor" BIGINT NOT NULL DEFAULT 0;
