# bullone

Order from any delivery app, pay with **$ANSEM**. A concierge "port site":
you build the cart on DoorDash / Uber Eats / Grubhub / Instacart as usual,
submit it here, pay in $ANSEM — we place the real order for you. Priced in
USD, settled in USDC via Jupiter; the business never eats slippage.

## How it works

1. Build your cart on the delivery app and note the checkout total (incl.
   their fees & tip). Don't place the order there.
2. Submit the order here: service, restaurant, items / cart link, address,
   and that total. We add a small concierge fee.
3. Pay in $ANSEM — one transaction that swaps to USDC with an on-chain
   `minimum_out` equal to the USD cost. If the market would deliver even one
   cent less, the transaction reverts; you just retry with a fresh quote.
4. Our team places the order on the service and updates your tracking page
   (`paid → confirmed → preparing → out_for_delivery → delivered`), including
   the platform's own tracking link when available.

## Quick start

```bash
npm install
copy .env.example .env.local   # then edit
npm run dev
```

Works out of the box with an in-memory store (orders lost on restart). For
persistence, create a Supabase project, run `supabase/schema.sql`, and fill in
the Supabase env vars.

**Required before real payments:** a treasury wallet with an initialized USDC
account. Generate + inspect with `node scripts/setup-treasury.mjs`, then fund
it with ~0.01 SOL and run `node scripts/setup-treasury.mjs --create-ata`.
The checkout API refuses to build payments until this is done.

**Live restaurant discovery:** the home page finds real restaurants near the
customer's address (OpenStreetMap data, keyless) with deep links into each
service to build the actual cart. The marketplaces have no public third-party
ordering API — for in-app menus/auto-ordering, license an aggregator like
MealMe and plug it into `/api/restaurants`.

## Pages

- `/` — order form, wallet connect, pay-with-$ANSEM checkout
- `/order/[id]` — customer order tracking (polls status)
- `/admin` — ops console: cross-check totals, place real orders, advance status

## Deploy

Built for Vercel (static frontend + serverless API routes, free tier).
Recurring costs: RPC free tier + domain. Customers pay network fees.

See `CLAUDE.md` for architecture details and the go-live checklist.
