// Create a relay order: the customer built their cart on an existing service
// (DoorDash, Uber Eats, …) and reports that checkout total. We charge
// total + service fee, quote it in $ANSEM with the volatility buffer, and the
// ops team places the real order after payment. The customer-entered total is
// cross-checked by ops before confirming — mismatches get canceled/refunded.
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { CONFIG } from "@/lib/config";
import { computeQuote } from "@/lib/pricing";
import { insertOrder } from "@/lib/store";
import { Order, SERVICES } from "@/lib/orders";

export const dynamic = "force-dynamic";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const service = str(body?.service, 40);
  const restaurant = str(body?.restaurant, 120);
  const orderDetails = str(body?.order_details, 2000);
  const cartLink = str(body?.cart_link, 500);
  const deliveryAddress = str(body?.delivery_address, 400);
  const contact = str(body?.contact, 200);
  const checkoutTotal = Number(body?.checkout_total_usd);

  if (!SERVICES.includes(service as any)) {
    return NextResponse.json({ error: `service must be one of: ${SERVICES.join(", ")}` }, { status: 400 });
  }
  if (!restaurant) return NextResponse.json({ error: "restaurant/store name required" }, { status: 400 });
  if (!orderDetails && !cartLink) {
    return NextResponse.json({ error: "order details or a cart link required" }, { status: 400 });
  }
  if (cartLink && !/^https?:\/\//i.test(cartLink)) {
    return NextResponse.json({ error: "cart link must be a http(s) URL" }, { status: 400 });
  }
  if (!deliveryAddress) return NextResponse.json({ error: "delivery address required" }, { status: 400 });
  if (!Number.isFinite(checkoutTotal) || checkoutTotal < 1) {
    return NextResponse.json({ error: "checkout total (USD) required, min $1" }, { status: 400 });
  }

  const checkoutTotalUsd = Math.round(checkoutTotal * 100) / 100;
  const feeUsd = Math.round(checkoutTotalUsd * CONFIG.serviceFeePct * 100) / 100;
  const amountUsd = Math.round((checkoutTotalUsd + feeUsd) * 100) / 100;
  if (amountUsd > CONFIG.maxOrderUsd) {
    return NextResponse.json(
      { error: `Order total incl. fee ($${amountUsd}) exceeds per-order cap of $${CONFIG.maxOrderUsd}` },
      { status: 400 }
    );
  }

  try {
    const quote = await computeQuote(amountUsd);
    const order: Order = {
      id: randomUUID(),
      created_at: new Date().toISOString(),
      service,
      restaurant,
      order_details: orderDetails,
      cart_link: cartLink || null,
      delivery_address: deliveryAddress,
      contact: contact || null,
      checkout_total_usd: checkoutTotalUsd,
      fee_usd: feeUsd,
      amount_usd: amountUsd,
      token_amount_quoted: quote.token_amount_units,
      token_price_at_quote: quote.token_price_usd,
      quote_expires_at: quote.expires_at,
      tx_signature: null,
      usdc_received: null,
      status: "pending_payment",
      customer_ref: str(body?.customer_ref, 200) || null,
      fulfillment_ref: null,
    };
    const saved = await insertOrder(order);
    return NextResponse.json({ order: saved, quote });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "order creation failed" }, { status: 502 });
  }
}
