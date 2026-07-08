// On-demand payment verification (no persistent listener): the client reports
// its transaction signature; we check that ONE transaction via RPC — confirmed,
// succeeded, and >= order cost in USDC landed in the treasury wallet.
// Hardening option for later: a Helius webhook posting here instead of
// trusting the client to report.
import { NextRequest, NextResponse } from "next/server";
import { assertServerConfig, usdToUsdcUnits } from "@/lib/config";
import { verifyPaymentTransaction } from "@/lib/solana";
import { getOrder, signatureAlreadyUsed, updateOrderStatus } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const configError = assertServerConfig();
  if (configError) return NextResponse.json({ error: configError }, { status: 500 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { orderId, signature } = body ?? {};
  if (!orderId || typeof signature !== "string" || signature.length < 32) {
    return NextResponse.json({ error: "orderId and signature required" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order) return NextResponse.json({ error: "order not found" }, { status: 404 });
  if (order.status !== "pending_payment") {
    // Idempotent success if this exact signature already paid this order.
    if (order.tx_signature === signature) return NextResponse.json({ order, alreadyVerified: true });
    return NextResponse.json({ error: `order is ${order.status}` }, { status: 409 });
  }

  if (await signatureAlreadyUsed(signature, orderId)) {
    return NextResponse.json({ error: "signature already used for another order" }, { status: 409 });
  }

  try {
    const check = await verifyPaymentTransaction(signature, usdToUsdcUnits(order.amount_usd));
    if (!check.ok) return NextResponse.json({ error: check.reason, retryable: true }, { status: 402 });

    // Guarded transition pending_payment -> paid (protects against double verify races).
    const updated = await updateOrderStatus(orderId, "pending_payment", {
      status: "paid",
      tx_signature: signature,
      usdc_received: check.usdcReceived,
    });
    if (!updated) {
      const current = await getOrder(orderId);
      return NextResponse.json({ order: current, alreadyVerified: true });
    }
    return NextResponse.json({ order: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "verification failed" }, { status: 502 });
  }
}
