// Jupiter aggregator integration: price lookup, swap quote, swap transaction build.
// Endpoints follow the lite-api.jup.ag free tier; base URL is configurable
// (JUPITER_BASE_URL) since Jupiter has moved hosts/versions before — if calls
// 404, check https://dev.jup.ag for current paths.

import { CONFIG } from "./config";

export type JupiterQuote = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  routePlan: unknown[];
  [k: string]: unknown;
};

async function jfetch(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(`${CONFIG.jupiterBaseUrl}${path}`, {
    ...init,
    headers: { accept: "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Jupiter ${path} -> ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

/** USD price for one whole token. Tries Price API v3, falls back to v2 response shape. */
export async function getTokenUsdPrice(mint: string): Promise<number> {
  const json = await jfetch(`/price/v3?ids=${mint}`);
  // v3 shape: { "<mint>": { usdPrice: number } }
  const v3 = json?.[mint]?.usdPrice;
  if (typeof v3 === "number" && v3 > 0) return v3;
  // v2 shape: { data: { "<mint>": { price: "0.0001" } } }
  const v2 = Number(json?.data?.[mint]?.price);
  if (Number.isFinite(v2) && v2 > 0) return v2;
  throw new Error(`No price returned for ${mint}`);
}

/** ExactIn quote: paymentToken -> USDC. amountIn is in token base units. */
export async function quoteTokenToUsdc(amountIn: bigint, slippageBps = 300): Promise<JupiterQuote> {
  const params = new URLSearchParams({
    inputMint: CONFIG.paymentTokenMint,
    outputMint: CONFIG.usdcMint,
    amount: amountIn.toString(),
    swapMode: "ExactIn",
    slippageBps: String(slippageBps),
  });
  return jfetch(`/swap/v1/quote?${params}`);
}

/**
 * Build the swap transaction with a hard minimum-out floor.
 * We override otherAmountThreshold to exactly the order cost in USDC units:
 * if the route would deliver even one unit less at execution time, the
 * transaction reverts on-chain. The business can never receive less than cost.
 */
export async function buildSwapTransaction(opts: {
  quote: JupiterQuote;
  userPublicKey: string;
  destinationTokenAccount: string; // treasury USDC ATA — funds land directly with the business
  minOutUsdcUnits: bigint;
}): Promise<{ swapTransaction: string; lastValidBlockHeight?: number }> {
  const quote: JupiterQuote = {
    ...opts.quote,
    otherAmountThreshold: opts.minOutUsdcUnits.toString(),
  };
  return jfetch(`/swap/v1/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: opts.userPublicKey,
      destinationTokenAccount: opts.destinationTokenAccount,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    }),
  });
}
