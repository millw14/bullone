"use client";

// Ops console for the concierge flow: load paid orders, cross-check the
// customer's stated total against the real cart, place the order on the
// actual service, save its order number / tracking link as fulfillment_ref,
// and advance the status. Guarded by ADMIN_SECRET.

import { useState } from "react";
import type { Order, OrderStatus } from "@/lib/orders";
import Logo from "@/components/Logo";

const NEXT_ACTIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  paid: ["confirmed", "canceled", "refunded"],
  confirmed: ["preparing", "canceled", "refunded"],
  preparing: ["out_for_delivery", "canceled", "refunded"],
  out_for_delivery: ["delivered", "refunded"],
  pending_payment: ["canceled"],
};

export default function AdminPage() {
  const [secret, setSecret] = useState("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/admin/advance", { headers: { "x-admin-secret": secret } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "failed");
      setOrders(d.orders);
    } catch (e: any) {
      setError(e.message);
      setOrders(null);
    } finally {
      setBusy(false);
    }
  }

  async function advance(order: Order, to: OrderStatus) {
    setError(null);
    let fulfillment_ref: string | undefined;
    if (to === "confirmed") {
      // Capture the platform's order number / tracking link when confirming.
      fulfillment_ref =
        window.prompt(`${order.service} order # or tracking link (optional):`, order.fulfillment_ref ?? "") ??
        undefined;
    }
    try {
      const r = await fetch("/api/admin/advance", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-secret": secret },
        body: JSON.stringify({ orderId: order.id, to, fulfillment_ref }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "failed");
      setOrders((os) => os?.map((o) => (o.id === order.id ? d.order : o)) ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <main className="container">
      <div className="topbar">
        <Logo tagline="ops console" />
      </div>
      <section className="card">
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <input
            type="password"
            placeholder="admin secret"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            style={{ flex: 1 }}
          />
          <button onClick={load} disabled={busy || !secret}>
            {busy ? "Loading…" : "Load orders"}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {orders && orders.length === 0 && <p className="muted">No orders yet.</p>}
        {orders && orders.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {orders.map((o) => (
              <div className="card" key={o.id} style={{ background: "var(--panel-2)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <b>
                    {o.restaurant} <span className="muted">via {o.service}</span>
                  </b>
                  <span>
                    <b>{o.status}</b> · ${o.amount_usd.toFixed(2)}{" "}
                    {o.usdc_received != null && <span className="success">({o.usdc_received.toFixed(2)} USDC in)</span>}
                  </span>
                </div>
                <p className="muted" style={{ margin: "6px 0", whiteSpace: "pre-wrap" }}>
                  {o.order_details || "(no details — see cart link)"}
                </p>
                <p className="muted" style={{ fontSize: 12 }}>
                  📍 {o.delivery_address}
                  {o.contact && <> · ☎ {o.contact}</>}
                  {o.cart_link && (
                    <>
                      {" "}
                      ·{" "}
                      <a href={o.cart_link} target="_blank" rel="noreferrer">
                        cart link
                      </a>
                    </>
                  )}
                  {" · "}stated total ${o.checkout_total_usd.toFixed(2)} + fee ${o.fee_usd.toFixed(2)}
                  {" · "}
                  {new Date(o.created_at).toLocaleString()}
                  {o.fulfillment_ref && <> · ref: {o.fulfillment_ref}</>}
                </p>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {(NEXT_ACTIONS[o.status] ?? []).map((to) => (
                    <button key={to} className="ghost" onClick={() => advance(o, to)}>
                      → {to.replaceAll("_", " ")}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
