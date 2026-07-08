// Server-side config. Everything tunable lives in env — see .env.example.

export const CONFIG = {
  rpcUrl: process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || "https://api.mainnet-beta.solana.com",
  treasuryWallet: process.env.TREASURY_WALLET || "",
  paymentTokenMint: process.env.PAYMENT_TOKEN_MINT || "9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump",
  usdcMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  usdcDecimals: 6,
  jupiterBaseUrl: process.env.JUPITER_BASE_URL || "https://lite-api.jup.ag",
  priceBuffer: Number(process.env.PRICE_BUFFER ?? "0.15"),
  quoteTtlSeconds: Number(process.env.QUOTE_TTL_SECONDS ?? "45"),
  maxOrderUsd: Number(process.env.MAX_ORDER_USD ?? "50"),
  // Concierge margin added on top of the service's checkout total.
  serviceFeePct: Number(process.env.SERVICE_FEE_PCT ?? "0.05"),
  adminSecret: process.env.ADMIN_SECRET || "",
};

export function assertServerConfig(): string | null {
  if (!CONFIG.treasuryWallet) return "TREASURY_WALLET is not configured";
  if (!(CONFIG.priceBuffer >= 0 && CONFIG.priceBuffer < 1)) return "PRICE_BUFFER must be in [0, 1)";
  return null;
}

/** USD → USDC base units (6 decimals), rounded down so we never demand more than cost. */
export function usdToUsdcUnits(usd: number): bigint {
  return BigInt(Math.floor(usd * 10 ** CONFIG.usdcDecimals));
}
