// Live restaurant discovery near the customer's address (OpenStreetMap data).
// GET /api/restaurants?address=...&service=DoorDash
import { NextRequest, NextResponse } from "next/server";
import { geocode, nearbyRestaurants, serviceDeepLink } from "@/lib/places";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address")?.trim() ?? "";
  const service = req.nextUrl.searchParams.get("service")?.trim() || "Other";
  if (address.length < 4) {
    return NextResponse.json({ error: "address required" }, { status: 400 });
  }
  try {
    const point = await geocode(address);
    if (!point) return NextResponse.json({ error: "address not found — try adding city/zip" }, { status: 404 });
    const restaurants = await nearbyRestaurants(point.lat, point.lon);
    return NextResponse.json({
      location: point.display,
      restaurants: restaurants.map((r) => ({ ...r, deep_link: serviceDeepLink(service, r.name) })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "restaurant lookup failed" }, { status: 502 });
  }
}
