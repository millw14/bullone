// Manual fulfillment (v1 concierge path): advance an order through the state
// machine from the /admin page. Guarded by ADMIN_SECRET.
import { NextRequest, NextResponse } from "next/server";
import { CONFIG } from "@/lib/config";
import { canTransition, OrderStatus } from "@/lib/orders";
import { getOrder, listOrders, updateOrderStatus } from "@/lib/store";

export const dynamic = "force-dynamic";

function authorized(req: NextRequest): boolean {
  const secret = req.headers.get("x-admin-secret");
  return !!CONFIG.adminSecret && CONFIG.adminSecret !== "change-me" && secret === CONFIG.adminSecret;
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ orders: await listOrders() });
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { orderId, to, fulfillment_ref } = body ?? {};
  const order = await getOrder(orderId);
  if (!order) return NextResponse.json({ error: "order not found" }, { status: 404 });

  if (!canTransition(order.status, to as OrderStatus)) {
    return NextResponse.json({ error: `illegal transition ${order.status} -> ${to}` }, { status: 409 });
  }

  const patch: any = { status: to };
  if (typeof fulfillment_ref === "string") patch.fulfillment_ref = fulfillment_ref.slice(0, 200);
  const updated = await updateOrderStatus(orderId, order.status, patch);
  if (!updated) return NextResponse.json({ error: "order changed concurrently, reload" }, { status: 409 });
  return NextResponse.json({ order: updated });
}
