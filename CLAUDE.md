# bullone — $ANSEM Concierge Food-Ordering Port Site

A normal web app (NOT on-chain hosting). Customers build a cart on an
**existing delivery service** (DoorDash, Uber Eats, Grubhub, Instacart, …),
submit that order here, and pay in **$ANSEM**
(`9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump`). The backend swaps the token
to USDC via Jupiter; the ops team then places the real order on the service
with the converted funds and tracks it through the state machine. Crypto is
only the checkout layer — this is the reseller/concierge fulfillment model.

## Guiding principles

- **Price in USD always.** $ANSEM is a payment rail, never the unit of account.
- **The business never eats slippage.** Buffered pricing + on-chain minimum-out swaps.
- **No always-on server.** Serverless + on-demand verification; idle cost ~zero.

## The concierge flow

1. Customer builds their cart on the delivery app, notes the checkout total
   (incl. that app's fees & tip), and submits it here with restaurant, order
   details / cart link, delivery address, contact.
2. We charge `checkout_total + SERVICE_FEE_PCT` in USD, quoted in $ANSEM with
   the volatility buffer. Customer signs one swap transaction.
3. Ops (at `/admin`) cross-checks the stated total against the real cart
   (mismatch ⇒ cancel/refund), places the order on the service, saves the
   platform's order # / tracking link as `fulfillment_ref`, and advances the
   status as the real order progresses.

## Restaurant discovery + payment setup (added 2026-07-08)

- `/api/restaurants` — live nearby-restaurant search: Nominatim geocoding +
  Overpass (OpenStreetMap) with mirror fallback, 10-min in-memory cache.
  Real data, keyless. Each result carries a deep link into the selected
  service's own search (DoorDash/Uber Eats/Grubhub/Instacart/Postmates) so
  the customer builds the real cart there. NOTE: the marketplaces expose no
  public third-party ordering API — for in-app menus/auto-ordering, license
  an aggregator (e.g. MealMe) and wire it into this route.
- `scripts/setup-treasury.mjs` — generates/loads the treasury keypair
  (.secrets/treasury-keypair.json, gitignored), prints the pubkey + USDC ATA,
  and with `--create-ata` creates the USDC token account (needs ~0.01 SOL).
  Jupiter swaps REQUIRE the destination token account to pre-exist; the
  checkout route pre-checks this and returns a clear 503 until it does.

## Architecture

- Next.js App Router (frontend + serverless API routes in one deploy — Vercel-ready).
- `src/lib/pricing.ts` — buffered quote: `token_amount = usd * (1 + BUFFER) / price`, rounded UP.
- `src/lib/jupiter.ts` — Jupiter price/quote/swap. `otherAmountThreshold` is overridden to
  exactly the order cost in USDC units → tx reverts on-chain if the business would
  receive less than cost. `destinationTokenAccount` = treasury USDC ATA.
- `src/app/api/verify` — on-demand payment verification: checks ONE tx via RPC
  (confirmed + USDC delta on treasury ATA ≥ order cost). No persistent listener.
  Hardening option: Helius webhook posting payment events instead of client-reported sigs.
- `src/lib/store.ts` — Supabase when configured, in-memory fallback for dev.
- `src/lib/orders.ts` — order state machine:
  `pending_payment → paid → confirmed → preparing → out_for_delivery → delivered`
  (↘ `canceled` / `refunded`). All transitions validated; DB updates are guarded
  by current-status to prevent races.

## Config (all tunable via env — see .env.example)

- `PRICE_BUFFER` (default 0.15): raise when $ANSEM liquidity is thin, lower when deep.
- `SERVICE_FEE_PCT` (default 0.05): concierge margin on top of the service's checkout total.
- `QUOTE_TTL_SECONDS` (default 45): quote validity window; expired quotes re-quote server-side.
- `MAX_ORDER_USD` (default 50): per-order cap — every order is a sell into the pool.
- `TREASURY_WALLET`: REQUIRED before taking live orders (receives USDC).
- `JUPITER_BASE_URL`: lite-api.jup.ag (free) or api.jup.ag (with key). If endpoints 404,
  check https://dev.jup.ag — Jupiter has moved hosts/versions before.

## Commands

- `npm run dev` — dev server (in-memory store if Supabase env unset)
- `npm run typecheck` — tsc --noEmit
- `npm run build` — production build

## Before taking live orders (flags)

1. Verify $ANSEM liquidity depth live (Jupiter / DEX screener). Thin pool ⇒ raise
   `PRICE_BUFFER` and lower `MAX_ORDER_USD`.
2. Regulatory: converting crypto→fiat on customers' behalf and reselling goods can
   trigger money-transmission / MSB rules, KYC/AML, sales tax. Get real legal advice.
   Also check each delivery service's ToS on ordering on behalf of third parties.
3. Set up Supabase (run `supabase/schema.sql`) — in-memory store loses orders on restart.
4. Set a strong `ADMIN_SECRET` (the default `change-me` is rejected by the API).
5. The customer-entered checkout total is trusted at payment time and verified by
   ops before placing — refund path must stay manual-but-reliable.
