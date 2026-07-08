// Build the payment transaction: Jupiter swap token -> USDC with a hard
// minimum-out equal to the order's USD cost, delivered straight to the
// treasury USDC account. If the market moved so the buffered amount no longer
// covers cost, the order is re-quoted and the client is told to retry (409).
import { NextRequest, NextResponse } from "next/server";
import { CONFIG, assertServerConfig, usdToUsdcUnits } from "@/lib/config";
import { quoteTokenToUsdc, buildSwapTransaction } from "@/lib/jupiter";
import { computeQuote } from "@/lib/pricing";
import { getConnection, treasuryUsdcAta } from "@/lib/solana";
import { getOrder, updateOrder } from "@/lib/store";

export const dynamic = "force-dynamic";

// Jupiter's swap requires the destination token account to already exist —
// it does not create it. Checked once and cached (accounts don't un-exist).
let treasuryAtaVerified = false;
async function ensureTreasuryAta(): Promise<string | null> {
  if (treasuryAtaVerified) return null;
  const info = await getConnection().getAccountInfo(treasuryUsdcAta());
  if (!info) {
    return "Treasury USDC account is not initialized — fund the treasury wallet with ~0.01 SOL and run: node scripts/setup-treasury.mjs --create-ata";
  }
  treasuryAtaVerified = true;
  return null;
}

export async function POST(req: NextRequest) {
  const configError = assertServerConfig();
  if (configError) return NextResponse.json({ error: configError }, { status: 500 });

  const ataError = await ensureTreasuryAta().catch((e) => `treasury check failed: ${e?.message}`);
  if (ataError) return NextResponse.json({ error: ataError }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { orderId, userPublicKey } = body ?? {};
  if (!orderId || !userPublicKey) {
    return NextResponse.json({ error: "orderId and userPublicKey required" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order) return NextResponse.json({ error: "order not found" }, { status: 404 });
  if (order.status !== "pending_payment") {
    return NextResponse.json({ error: `order is ${order.status}, not payable` }, { status: 409 });
  }

  // Expired quote → re-quote and ask the client to confirm the new amount.
  if (new Date(order.quote_expires_at).getTime() < Date.now()) {
    const fresh = await computeQuote(order.amount_usd);
    const updated = await updateOrder(order.id, {
      token_amount_quoted: fresh.token_amount_units,
      token_price_at_quote: fresh.token_price_usd,
      quote_expires_at: fresh.expires_at,
    });
    return NextResponse.json(
      { error: "quote expired — re-quoted", order: updated, requote: true },
      { status: 409 }
    );
  }

  const minOut = usdToUsdcUnits(order.amount_usd);

  try {
    const jupQuote = await quoteTokenToUsdc(BigInt(order.token_amount_quoted));

    // If the buffered amount no longer covers cost at current market, re-quote.
    if (BigInt(jupQuote.outAmount) < minOut) {
      const fresh = await computeQuote(order.amount_usd);
      const updated = await updateOrder(order.id, {
        token_amount_quoted: fresh.token_amount_units,
        token_price_at_quote: fresh.token_price_usd,
        quote_expires_at: fresh.expires_at,
      });
      return NextResponse.json(
        { error: "market moved — re-quoted", order: updated, requote: true },
        { status: 409 }
      );
    }

    const swap = await buildSwapTransaction({
      quote: jupQuote,
      userPublicKey,
      destinationTokenAccount: treasuryUsdcAta().toBase58(),
      minOutUsdcUnits: minOut,
    });

    return NextResponse.json({
      swapTransaction: swap.swapTransaction,
      lastValidBlockHeight: swap.lastValidBlockHeight ?? null,
      minOutUsdc: Number(minOut) / 10 ** CONFIG.usdcDecimals,
      tokenAmountUnits: order.token_amount_quoted,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "checkout failed" }, { status: 502 });
  }
}
