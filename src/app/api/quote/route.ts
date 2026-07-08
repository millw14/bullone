// Live buffered quote for a USD amount — used by the cart to preview token cost.
import { NextRequest, NextResponse } from "next/server";
import { CONFIG } from "@/lib/config";
import { computeQuote } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const usd = Number(req.nextUrl.searchParams.get("usd"));
  if (!Number.isFinite(usd) || usd <= 0) {
    return NextResponse.json({ error: "usd query param required (> 0)" }, { status: 400 });
  }
  if (usd > CONFIG.maxOrderUsd) {
    return NextResponse.json({ error: `Order exceeds per-order cap of $${CONFIG.maxOrderUsd}` }, { status: 400 });
  }
  try {
    const quote = await computeQuote(usd);
    return NextResponse.json({ usd, ...quote });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "quote failed" }, { status: 502 });
  }
}
