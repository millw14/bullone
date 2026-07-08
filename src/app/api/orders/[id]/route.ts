import { NextRequest, NextResponse } from "next/server";
import { getOrder } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const order = await getOrder(id);
  if (!order) return NextResponse.json({ error: "order not found" }, { status: 404 });
  return NextResponse.json({ order });
}
