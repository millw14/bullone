-- bullone schema (concierge / port-site model).
-- DEPLOYED 2026-07-08 to the shared Supabase project "Sakura"
-- (aofzomovaozcwcozokll, migration: bullone_orders_init).
-- The table is prefixed `bullone_` because the project is shared with other
-- apps; this file works unchanged if bullone ever moves to its own project.

create table if not exists public.bullone_orders (
  id uuid primary key,
  created_at timestamptz not null default now(),
  -- What to order, where (the customer builds the cart on the existing service)
  service text not null,
  restaurant text not null,
  order_details text not null default '',
  cart_link text,
  delivery_address text not null,
  contact text,
  -- Money: amount_usd = service checkout total + concierge fee
  checkout_total_usd numeric(10, 2) not null check (checkout_total_usd > 0),
  fee_usd numeric(10, 2) not null default 0,
  amount_usd numeric(10, 2) not null check (amount_usd > 0),
  token_amount_quoted text not null,          -- base units, stored as text (bigint-safe)
  token_price_at_quote double precision not null,
  quote_expires_at timestamptz not null,
  tx_signature text unique,                   -- unique: a signature can pay for one order only
  usdc_received numeric(12, 6),
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','confirmed','preparing','out_for_delivery','delivered','canceled','refunded')),
  customer_ref text,
  fulfillment_ref text                        -- the platform's order number / tracking link
);

create index if not exists bullone_orders_status_idx on public.bullone_orders (status);
create index if not exists bullone_orders_created_idx on public.bullone_orders (created_at desc);

-- The app only touches the database through server routes using the service
-- role key, so lock the table down for anon/authenticated clients.
alter table public.bullone_orders enable row level security;
-- no policies: only the service role (bypasses RLS) can read/write
