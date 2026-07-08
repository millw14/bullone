"use client";

import { use, useEffect, useState } from "react";
import type { Order } from "@/lib/orders";
import { STATUS_SEQUENCE } from "@/lib/orders";
import Logo from "@/components/Logo";

const TOKEN_SYMBOL = process.env.NEXT_PUBLIC_TOKEN_SYMBOL || "ANSEM";

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(`/api/orders/${id}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "failed to load order");
        if (alive) setOrder(d.order);
      } catch (e: any) {
        if (alive) setError(e.message);
      }
    };
    load();
    const t = setInterval(load, 10_000); // poll for status updates
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id]);

  const terminal = order && (order.status === "canceled" || order.status === "refunded");
  const currentIdx = order ? STATUS_SEQUENCE.indexOf(order.status) : -1;
  const fulfillmentIsLink = order?.fulfillment_ref && /^https?:\/\//i.test(order.fulfillment_ref);

  return (
    <main className="container" style={{ maxWidth: 640 }}>
      <div className="topbar">
        <Logo />
      </div>
      <section className="card">
        <h2>Order tracking</h2>
        <p className="muted" style={{ margin: "4px 0 12px", wordBreak: "break-all" }}>#{id}</p>
        {error && <p className="error">{error}</p>}
        {!order && !error && <p className="muted">Loading…</p>}
        {order && (
          <>
            {terminal ? (
              <p className="error" style={{ fontSize: 16, margin: "16px 0" }}>
                This order was <b>{order.status}</b>.
              </p>
            ) : (
              <div className="status-track">
                {STATUS_SEQUENCE.map((s, i) => (
                  <div key={s}>
                    <div className={`status-step ${i < currentIdx ? "done" : i === currentIdx ? "current" : ""}`}>
                      <div className="status-dot" />
                      <div className="status-label">{s.replaceAll("_", " ")}</div>
                    </div>
                    {i < STATUS_SEQUENCE.length - 1 && <div className="status-line" />}
                  </div>
                ))}
              </div>
            )}

            <h3 style={{ margin: "16px 0 6px" }}>
              {order.restaurant} <span className="muted">via {order.service}</span>
            </h3>
            {order.order_details && (
              <p className="muted" style={{ whiteSpace: "pre-wrap", marginBottom: 8 }}>{order.order_details}</p>
            )}
            <div className="cart-line">
              <span>{order.service} checkout total</span>
              <span>${order.checkout_total_usd.toFixed(2)}</span>
            </div>
            <div className="cart-line">
              <span>Concierge fee</span>
              <span>${order.fee_usd.toFixed(2)}</span>
            </div>
            <div className="cart-total">
              <span>Total paid</span>
              <span>${order.amount_usd.toFixed(2)}</span>
            </div>

            <div className="quote-box">
              {order.usdc_received != null && (
                <>
                  Settled: <b className="success">{order.usdc_received.toFixed(2)} USDC</b> (paid in ${TOKEN_SYMBOL})
                  <br />
                </>
              )}
              {order.tx_signature ? (
                <>
                  Tx:{" "}
                  <a href={`https://solscan.io/tx/${order.tx_signature}`} target="_blank" rel="noreferrer">
                    {order.tx_signature.slice(0, 8)}…{order.tx_signature.slice(-8)}
                  </a>
                  <br />
                </>
              ) : (
                <span>Awaiting payment confirmation…</span>
              )}
              {order.fulfillment_ref && (
                <>
                  {order.service} order:{" "}
                  {fulfillmentIsLink ? (
                    <a href={order.fulfillment_ref} target="_blank" rel="noreferrer">
                      track on {order.service}
                    </a>
                  ) : (
                    <b>{order.fulfillment_ref}</b>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
