// Data access layer. Uses Supabase when configured; otherwise an in-memory
// dev store so the app runs out of the box. The in-memory store loses data on
// restart and is NOT for production — configure Supabase before going live.

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { Order, OrderStatus } from "./orders";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Prefixed: bullone shares a Supabase project with other apps.
const ORDERS_TABLE = "bullone_orders";

let supabase: SupabaseClient | null = null;
if (supabaseUrl && serviceKey) {
  supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
}

export const usingSupabase = !!supabase;

// ---- in-memory fallback (dev only) ----
type G = typeof globalThis & { __bulloneOrders?: Map<string, Order> };
const g = globalThis as G;
const memOrders: Map<string, Order> = g.__bulloneOrders ?? new Map();
g.__bulloneOrders = memOrders;

export async function insertOrder(order: Order): Promise<Order> {
  if (supabase) {
    const { data, error } = await supabase.from(ORDERS_TABLE).insert(order).select().single();
    if (error) throw new Error(`insertOrder: ${error.message}`);
    return data as Order;
  }
  memOrders.set(order.id, order);
  return order;
}

export async function getOrder(id: string): Promise<Order | null> {
  if (supabase) {
    const { data, error } = await supabase.from(ORDERS_TABLE).select().eq("id", id).maybeSingle();
    if (error) throw new Error(`getOrder: ${error.message}`);
    return (data as Order) ?? null;
  }
  return memOrders.get(id) ?? null;
}

export async function updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
  if (supabase) {
    const { data, error } = await supabase.from(ORDERS_TABLE).update(patch).eq("id", id).select().single();
    if (error) throw new Error(`updateOrder: ${error.message}`);
    return data as Order;
  }
  const existing = memOrders.get(id);
  if (!existing) return null;
  const next = { ...existing, ...patch };
  memOrders.set(id, next);
  return next;
}

/** Guarded status transition update; returns null if the row's current status changed underneath us. */
export async function updateOrderStatus(id: string, from: OrderStatus, patch: Partial<Order>): Promise<Order | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from(ORDERS_TABLE)
      .update(patch)
      .eq("id", id)
      .eq("status", from)
      .select()
      .maybeSingle();
    if (error) throw new Error(`updateOrderStatus: ${error.message}`);
    return (data as Order) ?? null;
  }
  const existing = memOrders.get(id);
  if (!existing || existing.status !== from) return null;
  const next = { ...existing, ...patch };
  memOrders.set(id, next);
  return next;
}

/** Reject a tx signature that has already been used to pay for another order. */
export async function signatureAlreadyUsed(signature: string, exceptOrderId: string): Promise<boolean> {
  if (supabase) {
    const { data, error } = await supabase
      .from(ORDERS_TABLE)
      .select("id")
      .eq("tx_signature", signature)
      .neq("id", exceptOrderId)
      .limit(1);
    if (error) throw new Error(`signatureAlreadyUsed: ${error.message}`);
    return (data?.length ?? 0) > 0;
  }
  for (const o of memOrders.values()) {
    if (o.tx_signature === signature && o.id !== exceptOrderId) return true;
  }
  return false;
}

export async function listOrders(limit = 100): Promise<Order[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from(ORDERS_TABLE)
      .select()
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`listOrders: ${error.message}`);
    return (data as Order[]) ?? [];
  }
  return [...memOrders.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}
