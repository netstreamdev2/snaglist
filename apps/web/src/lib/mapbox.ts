/*
 * Mapbox search and road routes for trips, on the web. The same calls as
 * the phone (apps/mobile/src/lib/mapbox.ts), with the public token (pk…)
 * from NEXT_PUBLIC_MAPBOX_TOKEN. Results are shown on Mapbox's own tiles,
 * as their terms expect. The server recomputes a route before saving it,
 * so the kilometres on a claim never come from the browser.
 */
export const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
export const hasMapbox = MAPBOX_TOKEN.startsWith("pk.");

export type Place = { lat: number; lng: number; name: string | null };
export type Suggestion = { id: string; name: string; detail: string };
export type Route = { line: [number, number][]; km: number; minutes: number };

/** Mapbox light tiles as raster, for MapLibre. */
export const TILES = `https://api.mapbox.com/styles/v1/mapbox/light-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`;

export const newSession = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export const isPlace = (p: unknown): p is Place =>
  Boolean(p) &&
  typeof p === "object" &&
  Number.isFinite((p as Place).lat) &&
  Number.isFinite((p as Place).lng) &&
  Math.abs((p as Place).lat) <= 90 &&
  Math.abs((p as Place).lng) <= 180 &&
  ((p as Place).name === null || (typeof (p as Place).name === "string" && (p as Place).name!.length <= 200));

export async function suggest(q: string, session: string, near?: Place | null): Promise<Suggestion[]> {
  if (!hasMapbox || q.trim().length < 2) return [];
  const params = new URLSearchParams({ q: q.trim().slice(0, 200), session_token: session, country: "za", language: "en", limit: "7", access_token: MAPBOX_TOKEN });
  if (near) params.set("proximity", `${near.lng},${near.lat}`);
  try {
    const res = await fetch(`https://api.mapbox.com/search/searchbox/v1/suggest?${params}`);
    if (!res.ok) return [];
    const j = (await res.json()) as { suggestions?: { mapbox_id: string; name: string; full_address?: string; place_formatted?: string }[] };
    return (j.suggestions ?? []).map((s) => ({ id: s.mapbox_id, name: s.name, detail: s.full_address ?? s.place_formatted ?? "" }));
  } catch {
    return [];
  }
}

export async function retrieve(id: string, session: string): Promise<Place | null> {
  const params = new URLSearchParams({ session_token: session, access_token: MAPBOX_TOKEN });
  try {
    const res = await fetch(`https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(id)}?${params}`);
    if (!res.ok) return null;
    const j = (await res.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { name?: string; full_address?: string } }[] };
    const f = j.features?.[0];
    if (!f) return null;
    const [lng, lat] = f.geometry.coordinates;
    return { lat, lng, name: f.properties.full_address ?? f.properties.name ?? null };
  } catch {
    return null;
  }
}

/** A clicked point's address, for naming a dropped pin. */
export async function nameOf(p: Place): Promise<string | null> {
  if (!hasMapbox) return null;
  const params = new URLSearchParams({ longitude: String(p.lng), latitude: String(p.lat), language: "en", access_token: MAPBOX_TOKEN });
  try {
    const res = await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?${params}`);
    if (!res.ok) return null;
    const j = (await res.json()) as { features?: { properties: { full_address?: string; name?: string } }[] };
    const f = j.features?.[0]?.properties;
    return f?.full_address ?? f?.name ?? null;
  } catch {
    return null;
  }
}

/** The driving route between two places, with its road distance and time. */
export async function route(from: Place, to: Place): Promise<Route | null> {
  if (!hasMapbox) return null;
  const params = new URLSearchParams({ geometries: "geojson", overview: "full", access_token: MAPBOX_TOKEN });
  try {
    const res = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${from.lng},${from.lat};${to.lng},${to.lat}?${params}`, { cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const r = j.routes?.[0];
    if (j.code !== "Ok" || !r) return null;
    return { line: r.geometry.coordinates, km: Math.round(r.distance / 100) / 10, minutes: Math.round(r.duration / 60) };
  } catch {
    return null;
  }
}
