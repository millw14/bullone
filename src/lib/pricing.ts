// Buffered pricing: token_amount = (order_cost_usd * (1 + BUFFER)) / live_token_price
// The token is a payment rail; USD is always the unit of account.

import { CONFIG } from "./config";
import { getTokenUsdPrice } from "./jupiter";
import { getPaymentTokenDecimals } from "./solana";

export type PriceQuote = {
  token_price_usd: number;
  token_decimals: number;
  /** token base units the customer must swap in */
  token_amount_units: string;
  /** whole-token display amount */
  token_amount: number;
  buffer: number;
  expires_at: string; // ISO
};

export async function computeQuote(orderUsd: number): Promise<PriceQuote> {
  const [price, decimals] = await Promise.all([
    getTokenUsdPrice(CONFIG.paymentTokenMint),
    getPaymentTokenDecimals(),
  ]);
  const buffered = (orderUsd * (1 + CONFIG.priceBuffer)) / price;
  // Round UP in base units — rounding must never shave the buffer below cost.
  const units = BigInt(Math.ceil(buffered * 10 ** decimals));
  return {
    token_price_usd: price,
    token_decimals: decimals,
    token_amount_units: units.toString(),
    token_amount: Number(units) / 10 ** decimals,
    buffer: CONFIG.priceBuffer,
    expires_at: new Date(Date.now() + CONFIG.quoteTtlSeconds * 1000).toISOString(),
  };
}
