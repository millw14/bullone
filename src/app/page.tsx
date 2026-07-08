"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamicImport from "next/dynamic";
import { useRouter } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { SERVICES } from "@/lib/orders";
import HeroArt from "@/components/HeroArt";
import Logo from "@/components/Logo";

const WalletMultiButton = dynamicImport(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false }
);

const TOKEN_SYMBOL = process.env.NEXT_PUBLIC_TOKEN_SYMBOL || "ANSEM";
const FEE_PCT = Number(process.env.NEXT_PUBLIC_SERVICE_FEE_PCT || "0.05");

// Poster-card art per service: official brand glyph on the brand color
// (SVGs in /public/logos — Simple Icons + Wikimedia Commons).
const SERVICE_ART: Record<string, { bg: string; logo?: string; mark?: string }> = {
  DoorDash: { bg: "#ff3008", logo: "/logos/doordash.svg" },
  "Uber Eats": { bg: "#06c167", logo: "/logos/ubereats.svg" },
  Grubhub: { bg: "#ff5500", logo: "/logos/grubhub.svg" },
  Instacart: { bg: "#43b02a", logo: "/logos/instacart.svg" },
  Postmates: { bg: "#ffdf18", logo: "/logos/postmates.svg" },
  Other: { bg: "#5b4545", mark: "✦" },
};

type LiveQuote = {
  usd: number;
  token_price_usd: number;
  token_amount: number;
  buffer: number;
  expires_at: string;
};

export default function Home() {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, signTransaction } = useWallet();
  const formRef = useRef<HTMLElement | null>(null);

  const [service, setService] = useState<string>(SERVICES[0]);
  const [restaurant, setRestaurant] = useState("");
  const [details, setDetails] = useState("");
  const [cartLink, setCartLink] = useState("");
  const [address, setAddress] = useState("");
  const [contact, setContact] = useState("");
  const [totalStr, setTotalStr] = useState("");

  const [quote, setQuote] = useState<LiveQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live restaurant discovery (OpenStreetMap data + service deep links)
  type Place = { name: string; cuisine: string | null; distance_m: number; deep_link: string };
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [placesLocation, setPlacesLocation] = useState<string | null>(null);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);

  async function discover() {
    if (address.trim().length < 4) {
      setPlacesError("Enter your address first (street, city).");
      return;
    }
    setPlacesLoading(true);
    setPlacesError(null);
    try {
      const r = await fetch(`/api/restaurants?address=${encodeURIComponent(address)}&service=${encodeURIComponent(service)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "lookup failed");
      setPlaces(d.restaurants);
      setPlacesLocation(d.location);
    } catch (e: any) {
      setPlaces(null);
      setPlacesError(e.message);
    } finally {
      setPlacesLoading(false);
    }
  }

  const checkoutTotal = useMemo(() => {
    const n = Number(totalStr);
    return Number.isFinite(n) && n >= 1 ? Math.round(n * 100) / 100 : 0;
  }, [totalStr]);
  const feeUsd = Math.round(checkoutTotal * FEE_PCT * 100) / 100;
  const chargeUsd = Math.round((checkoutTotal + feeUsd) * 100) / 100;

  const refreshQuote = useCallback(async (usd: number) => {
    if (usd <= 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    try {
      const r = await fetch(`/api/quote?usd=${usd}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "quote failed");
      setQuote(d);
      setQuoteError(null);
    } catch (e: any) {
      setQuote(null);
      setQuoteError(e.message);
    }
  }, []);

  useEffect(() => {
    refreshQuote(chargeUsd);
    if (chargeUsd <= 0) return;
    const t = setInterval(() => refreshQuote(chargeUsd), 30_000);
    return () => clearInterval(t);
  }, [chargeUsd, refreshQuote]);

  const formReady =
    restaurant.trim() && address.trim() && checkoutTotal >= 1 && (details.trim() || cartLink.trim());

  async function checkout() {
    setError(null);
    if (!publicKey || !signTransaction) {
      setError("Connect a wallet first.");
      return;
    }
    try {
      // 1. Create the relay order (server computes fee + buffered $ANSEM quote).
      setBusy("Creating order…");
      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          service,
          restaurant,
          order_details: details,
          cart_link: cartLink,
          delivery_address: address,
          contact,
          checkout_total_usd: checkoutTotal,
          customer_ref: publicKey.toBase58(),
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderData.error ?? "order creation failed");
      const orderId: string = orderData.order.id;

      // 2. Get the swap transaction ($ANSEM -> USDC, minimum-out = cost).
      setBusy("Building payment…");
      let swapData: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const swapRes = await fetch("/api/checkout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orderId, userPublicKey: publicKey.toBase58() }),
        });
        const d = await swapRes.json();
        if (swapRes.ok) {
          swapData = d;
          break;
        }
        if (swapRes.status === 409 && d.requote) continue; // fresh quote saved server-side; retry
        throw new Error(d.error ?? "checkout failed");
      }
      if (!swapData) throw new Error("Price is moving too fast — please try again.");

      // 3. Sign and send.
      setBusy("Waiting for wallet signature…");
      const txBytes = Uint8Array.from(atob(swapData.swapTransaction), (c) => c.charCodeAt(0));
      const tx = VersionedTransaction.deserialize(txBytes);
      const signed = await signTransaction(tx);
      setBusy("Sending transaction…");
      const signature = await connection.sendRawTransaction(signed.serialize(), { maxRetries: 3 });

      // 4. Verify payment server-side (retry while the tx confirms).
      setBusy("Confirming payment…");
      let verified = false;
      for (let attempt = 0; attempt < 10; attempt++) {
        const vRes = await fetch("/api/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orderId, signature }),
        });
        const v = await vRes.json();
        if (vRes.ok) {
          verified = true;
          break;
        }
        if (vRes.status === 402 && v.retryable) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        throw new Error(v.error ?? "verification failed");
      }
      if (!verified) throw new Error(`Payment sent (${signature}) but not yet verified — check the order page.`);

      router.push(`/order/${orderId}`);
    } catch (e: any) {
      setError(e?.message ?? "checkout failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="container">
      <div className="topbar">
        <Logo tagline={`order from any delivery app · pay with $${TOKEN_SYMBOL}`} />
        <WalletMultiButton />
      </div>

      <section className="hero rise">
        <HeroArt />
        <div className="hero-inner">
          <div className="hero-kicker">Order</div>
          <h1>Any Food, Anywhere</h1>
          <p>
            Build your cart on DoorDash, Uber Eats, Grubhub and more — then pay in ${TOKEN_SYMBOL}. Priced in USD,
            settled on-chain, delivered to your door.
          </p>
          <button onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth" })}>
            Start an order <span className="chev">›</span>
          </button>
        </div>
      </section>

      <h2 className="rise rise-1" style={{ fontSize: 26, marginBottom: 4 }}>Choose your service</h2>
      <p className="muted rise rise-1" style={{ marginBottom: 4 }}>
        Where should we place your order?
      </p>
      <div className="service-grid rise rise-2">
        {SERVICES.map((s) => {
          const art = SERVICE_ART[s] ?? SERVICE_ART.Other;
          return (
            <div
              key={s}
              className={`poster ${service === s ? "selected" : ""}`}
              onClick={() => setService(s)}
              role="radio"
              aria-checked={service === s}
              tabIndex={0}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setService(s)}
            >
              <div className="poster-art" style={{ background: art.bg }}>
                {art.logo ? <img src={art.logo} alt={`${s} logo`} /> : art.mark}
              </div>
              <div className="poster-label">{s}</div>
            </div>
          );
        })}
      </div>

      <section className="card cream rise rise-3" style={{ marginBottom: 22 }}>
        <h2 style={{ fontSize: 26, marginBottom: 4 }}>What's around you</h2>
        <p className="muted" style={{ marginBottom: 14 }}>
          Live places near your address — pick one, then build your exact cart on {service}.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            style={{ flex: 1, minWidth: 220 }}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Your address (street, city, zip)"
            onKeyDown={(e) => e.key === "Enter" && discover()}
          />
          <button onClick={discover} disabled={placesLoading}>
            {placesLoading ? "Searching…" : "Find food nearby"} <span className="chev">›</span>
          </button>
        </div>
        {placesError && <p className="error">{placesError}</p>}
        {placesLocation && (
          <p className="muted" style={{ marginTop: 10 }}>
            📍 {placesLocation}
          </p>
        )}
        {places && places.length === 0 && <p className="muted" style={{ marginTop: 10 }}>Nothing found nearby — try a broader address.</p>}
        {places && places.length > 0 && (
          <div className="place-grid">
            {places.map((p) => (
              <div
                key={p.name}
                className={`place ${restaurant === p.name ? "selected" : ""}`}
                onClick={() => setRestaurant(p.name)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setRestaurant(p.name)}
              >
                <div>
                  <b>{p.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {p.cuisine ?? "restaurant"} · {p.distance_m < 1000 ? `${p.distance_m} m` : `${(p.distance_m / 1000).toFixed(1)} km`}
                  </div>
                </div>
                <a
                  href={p.deep_link}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title={`Search "${p.name}" on ${service} to build your cart`}
                >
                  {service} ↗
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid">
        <section className="card cream rise rise-3" ref={formRef as any} id="order-form">
          <h2 style={{ fontSize: 26, marginBottom: 6 }}>Your order</h2>
          <p className="muted" style={{ marginBottom: 18 }}>
            Build your cart on {service} as usual, then bring it here. We place the order for you — you pay in $
            {TOKEN_SYMBOL}.
          </p>

          <div className="form-grid">
            <label>
              Restaurant / store
              <input value={restaurant} onChange={(e) => setRestaurant(e.target.value)} placeholder="e.g. Chipotle — 5th Ave" />
            </label>
            <label>
              Checkout total on {service} (USD, incl. their fees & tip)
              <input
                type="number"
                min="1"
                step="0.01"
                value={totalStr}
                onChange={(e) => setTotalStr(e.target.value)}
                placeholder="e.g. 27.40"
              />
            </label>
            <label className="full">
              Order details
              <textarea
                rows={4}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={"1× Burrito bowl, chicken, extra guac\n1× Chips & queso\nNotes: no cilantro"}
              />
            </label>
            <label className="full">
              Cart / group-order link <span className="muted">(optional — best way for us to match your cart exactly)</span>
              <input value={cartLink} onChange={(e) => setCartLink(e.target.value)} placeholder="https://…" />
            </label>
            <label className="full">
              Delivery address
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, apt, city, zip" />
            </label>
            <label>
              Contact <span className="muted">(phone/telegram, for order issues)</span>
              <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="optional" />
            </label>
          </div>
        </section>

        <aside className="card rise rise-4" style={{ alignSelf: "start", position: "sticky", top: 16 }}>
          <h2 style={{ fontSize: 26, marginBottom: 10 }}>Pay with ${TOKEN_SYMBOL}</h2>
          {checkoutTotal < 1 && <p className="muted">Enter your {service} checkout total to see the price.</p>}
          {checkoutTotal >= 1 && (
            <>
              <div className="cart-line">
                <span>{service} checkout total</span>
                <span>${checkoutTotal.toFixed(2)}</span>
              </div>
              <div className="cart-line">
                <span>Concierge fee ({(FEE_PCT * 100).toFixed(0)}%)</span>
                <span>${feeUsd.toFixed(2)}</span>
              </div>
              <div className="cart-total">
                <span>Total</span>
                <span>${chargeUsd.toFixed(2)}</span>
              </div>
              <div className="quote-box">
                {quote ? (
                  <>
                    Pay ≈{" "}
                    <b>
                      {quote.token_amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${TOKEN_SYMBOL}
                    </b>
                    <br />
                    <span>
                      incl. {(quote.buffer * 100).toFixed(0)}% volatility buffer · on-chain minimum-out protects the
                      swap
                    </span>
                  </>
                ) : quoteError ? (
                  <span className="error">Quote unavailable: {quoteError}</span>
                ) : (
                  "Fetching live token quote…"
                )}
              </div>
              <button
                style={{ width: "100%", marginTop: 14, padding: "13px 0" }}
                onClick={checkout}
                disabled={!!busy || !quote || !formReady}
              >
                {busy ?? (publicKey ? `Pay with $${TOKEN_SYMBOL}` : "Connect wallet to pay")}{" "}
                {!busy && <span className="chev">›</span>}
              </button>
              {!formReady && (
                <p className="muted" style={{ marginTop: 8 }}>
                  Fill in restaurant, address, and order details (or a cart link) to continue.
                </p>
              )}
              {error && <p className="error">{error}</p>}
            </>
          )}
          <p className="muted" style={{ marginTop: 14, fontSize: 12.5 }}>
            After payment our team places your order on {service} and you can track every step on your order page.
            If the real total doesn't match, we cancel and refund.
          </p>
        </aside>
      </div>
    </main>
  );
}
