import { useEffect, useRef } from "react";
import { File, Paths } from "expo-file-system";
import * as Location from "expo-location";
import * as Sharing from "expo-sharing";
import { extractTextFromImage, isSupported as canRead } from "expo-text-extractor";
import type { Viewer } from "./session";
import { supabase, topic } from "./supabase";

/*
 * Trips: four ways to log kilometres, all ending in one record.
 *   odometer – start and arrival readings, typed or read from a photo
 *   photo    – odometer photos at the start and end, each with where and
 *              when it was taken (location only at those two moments)
 *   route    – a Mapbox road route to where you went
 *   manual   – the kilometres, entered directly
 * The database works out the distance; only the driver adds, changes or
 * deletes a trip; their admins can read them.
 */

export type TripMethod = "odometer" | "photo" | "route" | "manual";
export type Place = { lat: number; lng: number; name: string | null };

export type Trip = {
  id: string;
  method: TripMethod;
  purpose: string;
  client: string | null;
  ticketId: string | null;
  startKm: number | null;
  endKm: number | null;
  routeKm: number | null;
  distanceKm: number | null;
  startedAt: string;
  endedAt: string | null;
  startPhoto: string | null;
  endPhoto: string | null;
  start: Place | null;
  end: Place | null;
  readBy: "device" | "gemini" | "openai" | "person" | null;
  note: string | null;
};

export const METHOD_LABEL: Record<TripMethod, string> = { odometer: "Odometer", photo: "Photo + location", route: "Map route", manual: "Manual" };

/** Trips are for the people who drive to sites (by job title; a label, never access). */
export const drivesForWork = (v: Viewer | null) => Boolean(v?.title && /technician|field/i.test(v.title));

const COLS =
  "id, method, purpose, client, ticket_id, start_km, end_km, route_km, distance_km, started_at, ended_at, start_photo, end_photo, note, start_lat, start_lng, start_place, end_lat, end_lng, end_place, photo_read_by";
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const place = (lat: unknown, lng: unknown, name: unknown): Place | null => (lat == null || lng == null ? null : { lat: Number(lat), lng: Number(lng), name: (name as string | null) ?? null });

const toTrip = (r: Record<string, unknown>): Trip => ({
  id: r.id as string,
  method: (r.method as TripMethod) ?? "odometer",
  purpose: r.purpose as string,
  client: (r.client as string | null) ?? null,
  ticketId: (r.ticket_id as string | null) ?? null,
  startKm: num(r.start_km),
  endKm: num(r.end_km),
  routeKm: num(r.route_km),
  distanceKm: num(r.distance_km),
  startedAt: r.started_at as string,
  endedAt: (r.ended_at as string | null) ?? null,
  startPhoto: (r.start_photo as string | null) ?? null,
  endPhoto: (r.end_photo as string | null) ?? null,
  start: place(r.start_lat, r.start_lng, r.start_place),
  end: place(r.end_lat, r.end_lng, r.end_place),
  readBy: (r.photo_read_by as Trip["readBy"]) ?? null,
  note: (r.note as string | null) ?? null,
});

/** Your own trips, newest first (the last ~3 months). */
export async function loadMyTrips(me: string): Promise<Trip[]> {
  const since = new Date(Date.now() - 95 * 86400e3).toISOString();
  const { data } = await supabase.from("trips").select(COLS).eq("user_id", me).gte("started_at", since).order("started_at", { ascending: false }).limit(300);
  return (data ?? []).map(toTrip);
}

/** The odometer reading your last finished trip ended on (a good guess for the next start). */
export async function lastReading(me: string): Promise<number | null> {
  const { data } = await supabase.from("trips").select("end_km").eq("user_id", me).not("end_km", "is", null).order("ended_at", { ascending: false }).limit(1).maybeSingle();
  return data?.end_km == null ? null : Number(data.end_km);
}

function tripError(err: { code?: string; message?: string }) {
  if (err.code === "23505") return "You already have a trip on the road. Arrive first, then start the next.";
  if (err.message?.includes("arrival") || err.message?.includes("end_km") || err.message?.includes("check")) return "The arrival reading must be at or above the start, and under 3 000 km more.";
  if (err.message?.includes("isn't in this workspace")) return "That ticket isn't in this workspace.";
  return "That didn't save. Check your connection and try again.";
}

const tenth = (n: number) => Math.round(n * 10) / 10;

export async function startTrip(input: {
  orgId: string;
  purpose: string;
  client: string;
  ticketId: string | null;
  startKm: number;
  photo: string | null;
  method?: "odometer" | "photo";
  at?: Place | null;
  readBy?: Trip["readBy"];
}): Promise<{ trip: Trip } | { error: string }> {
  if (!Number.isFinite(input.startKm) || input.startKm < 0) return { error: "Enter the odometer reading." };
  const { data, error } = await supabase
    .from("trips")
    .insert({
      org_id: input.orgId,
      method: input.method ?? "odometer",
      purpose: (input.purpose.trim() || "Trip").slice(0, 120),
      client: input.client.trim().slice(0, 120) || null,
      ticket_id: input.ticketId,
      start_km: tenth(input.startKm),
      start_photo: input.photo,
      start_lat: input.at?.lat ?? null,
      start_lng: input.at?.lng ?? null,
      start_place: input.at?.name?.slice(0, 200) ?? null,
      photo_read_by: input.readBy ?? null,
    })
    .select(COLS)
    .single();
  if (error || !data) return { error: tripError(error ?? {}) };
  return { trip: toTrip(data) };
}

export async function arriveTrip(id: string, endKm: number, photo: string | null, at?: Place | null): Promise<{ trip: Trip } | { error: string }> {
  if (!Number.isFinite(endKm)) return { error: "Enter the odometer reading." };
  const { data, error } = await supabase
    .from("trips")
    .update({ end_km: tenth(endKm), ended_at: new Date().toISOString(), end_photo: photo, end_lat: at?.lat ?? null, end_lng: at?.lng ?? null, end_place: at?.name?.slice(0, 200) ?? null })
    .eq("id", id)
    .select(COLS)
    .single();
  if (error || !data) return { error: tripError(error ?? {}) };
  return { trip: toTrip(data) };
}

/** Route and manual trips are logged whole: the distance is the road route (or the number entered). */
export async function logWholeTrip(input: {
  orgId: string;
  method: "route" | "manual";
  km: number;
  purpose: string;
  client: string;
  ticketId: string | null;
  from?: Place | null;
  to?: Place | null;
  note?: string;
}): Promise<{ trip: Trip } | { error: string }> {
  if (!Number.isFinite(input.km) || input.km <= 0 || input.km > 3000) return { error: "The distance must be between 0 and 3 000 km." };
  const { data, error } = await supabase
    .from("trips")
    .insert({
      org_id: input.orgId,
      method: input.method,
      purpose: (input.purpose.trim() || "Trip").slice(0, 120),
      client: input.client.trim().slice(0, 120) || null,
      ticket_id: input.ticketId,
      route_km: tenth(input.km),
      start_lat: input.from?.lat ?? null,
      start_lng: input.from?.lng ?? null,
      start_place: input.from?.name?.slice(0, 200) ?? null,
      end_lat: input.to?.lat ?? null,
      end_lng: input.to?.lng ?? null,
      end_place: input.to?.name?.slice(0, 200) ?? null,
      note: input.note?.trim().slice(0, 500) || null,
    })
    .select(COLS)
    .single();
  if (error || !data) return { error: tripError(error ?? {}) };
  return { trip: toTrip(data) };
}

export async function editTrip(id: string, patch: { startKm?: number; endKm?: number | null; routeKm?: number; purpose?: string; client?: string | null; note?: string | null }): Promise<string | null> {
  const row: Record<string, unknown> = {};
  if (patch.startKm !== undefined) row.start_km = tenth(patch.startKm);
  if (patch.endKm !== undefined) row.end_km = patch.endKm === null ? null : tenth(patch.endKm);
  if (patch.routeKm !== undefined) row.route_km = tenth(patch.routeKm);
  if (patch.purpose !== undefined) row.purpose = patch.purpose.trim().slice(0, 120) || "Trip";
  if (patch.client !== undefined) row.client = patch.client?.trim().slice(0, 120) || null;
  if (patch.note !== undefined) row.note = patch.note?.trim().slice(0, 500) || null;
  const { error } = await supabase.from("trips").update(row).eq("id", id);
  return error ? tripError(error) : null;
}

export async function deleteTrip(id: string): Promise<string | null> {
  const { error } = await supabase.from("trips").delete().eq("id", id);
  return error ? "That didn't delete. Try again." : null;
}

/** Keeps the odometer photo with the trip (private: you and your admins). */
export async function saveOdometerPhoto(orgId: string, me: string, uri: string): Promise<string | null> {
  const path = `${orgId}/${me}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
  try {
    const body = await (await fetch(uri)).arrayBuffer();
    const { error } = await supabase.storage.from("trip-photos").upload(path, body, { contentType: "image/jpeg" });
    return error ? null : path;
  } catch {
    return null;
  }
}

export async function photoUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from("trip-photos").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/**
 * Reads an odometer from a photo, on the phone (the fallback when AI isn't
 * available). Returns the likeliest readings first: whole numbers of 3–7
 * digits, preferring ones next to "km", longer ones, and, when arriving,
 * ones just above the start reading. The person always confirms.
 */
export async function readOdometer(uri: string, above?: number): Promise<number[]> {
  if (!canRead) return [];
  let lines: string[] = [];
  try {
    lines = await extractTextFromImage(uri);
  } catch {
    return [];
  }
  const scores = new Map<number, number>();
  for (const line of lines) {
    const nearKm = /\bkm\b|odo|total/i.test(line);
    for (const m of line.matchAll(/\d(?:[\d ]*\d)?(?:[.,]\d)?/g)) {
      const whole = m[0].split(/[.,]/)[0]!.replace(/\D/g, "");
      if (whole.length < 3 || whole.length > 7) continue;
      const value = Number(whole);
      let score = whole.length * 2 + (nearKm ? 6 : 0);
      if (above !== undefined) score += value >= above && value - above <= 3000 ? 25 : -25;
      scores.set(value, Math.max(scores.get(value) ?? -Infinity, score));
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([v]) => v)
    .slice(0, 4);
}

export const canReadPhotos = canRead;

/** The Snaglist server (AI reading, exports). In development the phone reaches the PC over USB (adb reverse tcp:3000). */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://127.0.0.1:3000";

/**
 * Reads the odometer with AI on the server (Gemini, then OpenAI): it knows
 * the odometer from the speedometer and trip meters. Null when AI isn't
 * set up or can't read it, so the caller falls back to the phone's reading.
 */
export async function readOdometerAI(base64: string, mime: string): Promise<{ km: number; provider: "gemini" | "openai"; confidence: number } | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const res = await fetch(`${API_URL}/api/odometer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ image: base64, mime }),
      // The server gives Gemini 12 s and OpenAI 10 s; past this, offer the other ways.
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { km: number | null; provider: "gemini" | "openai"; confidence: number };
    return j.km === null ? null : { km: j.km, provider: j.provider, confidence: j.confidence };
  } catch {
    return null;
  }
}

/**
 * Where you are right now, once: asked only when you take a trip photo or
 * plan a route, never in the background. Null if you say no.
 */
export async function here(): Promise<Place | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const { latitude: lat, longitude: lng } = pos.coords;
    let name: string | null = null;
    try {
      const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      if (a) name = [a.name && a.name !== a.street ? a.name : null, a.street, a.district ?? a.subregion, a.city].filter(Boolean).slice(0, 3).join(", ") || null;
    } catch {
      // The place name is a nicety; the coordinates are what count.
    }
    return { lat, lng, name };
  } catch {
    return null;
  }
}

/** "84 512.3" */
export function km(n: number) {
  const [i, d] = n.toFixed(1).split(".");
  return `${Number(i).toLocaleString("en-ZA").replace(/,/g, " ")}${d === "0" ? "" : `.${d}`}`;
}

/** This month in Johannesburg, as YYYY-MM. */
export const currentMonth = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);

/**
 * Downloads a month's mileage as Excel or PDF from the web server and opens
 * the share sheet (email, WhatsApp, Drive…). The sign-in token travels in a
 * header, never in the address; the server reads as you, so it only holds
 * trips you're allowed to see.
 */
export async function shareMonth(orgId: string, month: string, format: "xlsx" | "pdf"): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return "Sign in again to export.";
  const dest = new File(Paths.cache, `snaglist-mileage-${month}.${format}`);
  try {
    const file = await File.downloadFileAsync(`${API_URL}/api/trips/export?org=${orgId}&month=${month}&format=${format}`, dest, { headers: { Authorization: `Bearer ${token}` }, idempotent: true });
    if (!(await Sharing.isAvailableAsync())) return "Sharing isn't available on this phone.";
    await Sharing.shareAsync(file.uri, {
      mimeType: format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      dialogTitle: `Mileage ${month}`,
      UTI: format === "xlsx" ? "org.openxmlformats.spreadsheetml.sheet" : "com.adobe.pdf",
    });
    return null;
  } catch {
    return "Couldn't make the export. Check you're online and try again.";
  }
}

/** Calls `onChange` whenever one of your trips changes anywhere (this phone, another, or the web console). */
export function useTripsLive(me: string | undefined, onChange: () => void) {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    if (!me) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(topic(`my-trips:${me}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "trips", filter: `user_id=eq.${me}` }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => latest.current(), 300);
      })
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [me]);
}
