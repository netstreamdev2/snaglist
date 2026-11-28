import type { Place } from "./trips";

/*
 * Mapbox search and road routes for trips. Only the public token (pk…)
 * is used, from EXPO_PUBLIC_MAPBOX_TOKEN in apps/mobile/.env.local;
 * public tokens are meant to ship in apps (restrict it to Snaglist in the
 * Mapbox account). Results are shown on a Mapbox map, as their terms expect.
 */
export const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? "";
export const hasMapbox = MAPBOX_TOKEN.startsWith("pk.");

export type Suggestion = { id: string; name: string; detail: string };

/** A new search session (Mapbox bills a typing session and its pick together). */
export const newSession = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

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

export type Route = { line: [number, number][]; km: number; minutes: number };

/** The driving route between two places, with its road distance and time. */
export async function route(from: Place, to: Place): Promise<Route | null> {
  if (!hasMapbox) return null;
  const params = new URLSearchParams({ geometries: "geojson", overview: "full", access_token: MAPBOX_TOKEN });
  try {
    const res = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${from.lng},${from.lat};${to.lng},${to.lat}?${params}`);
    if (!res.ok) return null;
    const j = (await res.json()) as { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const r = j.routes?.[0];
    if (j.code !== "Ok" || !r) return null;
    return { line: r.geometry.coordinates, km: Math.round(r.distance / 100) / 10, minutes: Math.round(r.duration / 60) };
  } catch {
    return null;
  }
}
