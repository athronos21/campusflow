export function getFeeBps(envKey: string, defaultBps = 100): number {
  const raw = process.env[envKey];
  if (raw === undefined || raw.trim() === '') {
    return Math.min(2500, Math.max(0, defaultBps));
  }
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    return Math.min(2500, Math.max(0, defaultBps));
  }
  return Math.min(2500, Math.max(0, parsed));
}

export function calculatePurchaseFees(subtotalMinor: bigint): {
  buyerFeeMinor: bigint;
  merchantFeeMinor: bigint;
  totalMinor: bigint;
} {
  const buyerBps = getFeeBps('PURCHASE_BUYER_FEE_BPS', 100);
  const merchantBps = getFeeBps('PURCHASE_MERCHANT_FEE_BPS', 100);
  const buyerFeeMinor = (subtotalMinor * BigInt(buyerBps)) / 10000n;
  const merchantFeeMinor = (subtotalMinor * BigInt(merchantBps)) / 10000n;
  const totalMinor = subtotalMinor + buyerFeeMinor;

  return {
    buyerFeeMinor,
    merchantFeeMinor,
    totalMinor,
  };
}
