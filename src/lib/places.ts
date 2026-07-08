// Live restaurant discovery, keyless: Nominatim (geocoding) + Overpass
// (OpenStreetMap places). Real data, no API key, fine at low volume.
// For true in-app menus + programmatic ordering on DoorDash/Uber Eats etc.,
// plug a licensed aggregator (e.g. MealMe) into /api/restaurants — the
// marketplaces themselves expose no public third-party ordering API.

export type Restaurant = {
  name: string;
  cuisine: string | null;
  distance_m: number;
};

export type GeoPoint = { lat: number; lon: number; display: string };

const UA = "bullone/0.1 (food ordering dev app)";

// Cache lookups: Nominatim asks for max 1 req/s, and addresses repeat.
type CacheEntry<T> = { at: number; value: T };
const TTL_MS = 10 * 60 * 1000;
const geoCache = new Map<string, CacheEntry<GeoPoint | null>>();
const placeCache = new Map<string, CacheEntry<Restaurant[]>>();

function cached<T>(map: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const hit = map.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  return undefined;
}

export async function geocode(address: string): Promise<GeoPoint | null> {
  const key = address.trim().toLowerCase();
  const hit = cached(geoCache, key);
  if (hit !== undefined) return hit;

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (!res.ok) throw new Error(`geocoding failed (${res.status})`);
  const results = await res.json();
  const first = Array.isArray(results) ? results[0] : null;
  const point = first ? { lat: Number(first.lat), lon: Number(first.lon), display: String(first.display_name) } : null;
  geoCache.set(key, { at: Date.now(), value: point });
  return point;
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

export async function nearbyRestaurants(lat: number, lon: number, radiusM = 2500): Promise<Restaurant[]> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)},${radiusM}`;
  const hit = cached(placeCache, key);
  if (hit !== undefined) return hit;

  const query = `
[out:json][timeout:12];
(
  node["amenity"~"restaurant|fast_food"]["name"](around:${radiusM},${lat},${lon});
  way["amenity"~"restaurant|fast_food"]["name"](around:${radiusM},${lat},${lon});
);
out center tags 60;`;

  // The public Overpass instances rate-limit/overload independently — try each.
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ];
  let json: any = null;
  let lastStatus = 0;
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "User-Agent": UA },
        body: `data=${encodeURIComponent(query)}`,
        cache: "no-store",
      });
      if (res.ok) {
        json = await res.json();
        break;
      }
      lastStatus = res.status;
    } catch {
      lastStatus = -1;
    }
  }
  if (!json) throw new Error(`places lookup failed (all Overpass mirrors busy, last status ${lastStatus}) — try again in a minute`);

  const seen = new Set<string>();
  const out: Restaurant[] = [];
  for (const el of json?.elements ?? []) {
    const name: string | undefined = el.tags?.name;
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const plat = el.lat ?? el.center?.lat;
    const plon = el.lon ?? el.center?.lon;
    if (typeof plat !== "number" || typeof plon !== "number") continue;
    out.push({
      name,
      cuisine: el.tags?.cuisine ? String(el.tags.cuisine).split(";")[0].replaceAll("_", " ") : null,
      distance_m: haversineM(lat, lon, plat, plon),
    });
  }
  out.sort((a, b) => a.distance_m - b.distance_m);
  const top = out.slice(0, 24);
  placeCache.set(key, { at: Date.now(), value: top });
  return top;
}

/** Search deep link into each service so the customer can build the real cart. */
export function serviceDeepLink(service: string, query: string): string {
  const q = encodeURIComponent(query);
  switch (service) {
    case "DoorDash":
      return `https://www.doordash.com/search/store/${q}`;
    case "Uber Eats":
      return `https://www.ubereats.com/search?q=${q}`;
    case "Grubhub":
      return `https://www.grubhub.com/search?queryText=${q}`;
    case "Instacart":
      return `https://www.instacart.com/store/s?k=${q}`;
    case "Postmates":
      return `https://postmates.com/search?q=${q}`;
    default:
      return `https://www.google.com/search?q=${q}+delivery`;
  }
}
