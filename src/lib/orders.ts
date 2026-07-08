export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "confirmed"
  | "preparing"
  | "out_for_delivery"
  | "delivered"
  | "canceled"
  | "refunded";

// Services we relay orders to. "other" covers anything with a shareable cart.
export const SERVICES = ["DoorDash", "Uber Eats", "Grubhub", "Instacart", "Postmates", "Other"] as const;
export type Service = (typeof SERVICES)[number];

export type Order = {
  id: string;
  created_at: string;
  // What to order, where — the customer builds the cart on the existing
  // service; we relay it. This is a port site, not a restaurant.
  service: string;
  restaurant: string;
  order_details: string;
  cart_link: string | null;
  delivery_address: string;
  contact: string | null;
  // Money: amount_usd is what we charge = service checkout total + our fee.
  checkout_total_usd: number;
  fee_usd: number;
  amount_usd: number;
  token_amount_quoted: string; // base units as string (bigint-safe)
  token_price_at_quote: number; // USD per whole token
  quote_expires_at: string;
  tx_signature: string | null;
  usdc_received: number | null;
  status: OrderStatus;
  customer_ref: string | null;
  fulfillment_ref: string | null; // the platform's order number / tracking link
};

// State machine: pending_payment → paid → confirmed → preparing → out_for_delivery → delivered
//                                    ↘ canceled / refunded
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["paid", "canceled"],
  paid: ["confirmed", "canceled", "refunded"],
  confirmed: ["preparing", "canceled", "refunded"],
  preparing: ["out_for_delivery", "canceled", "refunded"],
  out_for_delivery: ["delivered", "refunded"],
  delivered: [],
  canceled: [],
  refunded: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export const STATUS_SEQUENCE: OrderStatus[] = [
  "pending_payment",
  "paid",
  "confirmed",
  "preparing",
  "out_for_delivery",
  "delivered",
];
