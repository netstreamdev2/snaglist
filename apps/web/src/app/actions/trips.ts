"use server";

import { revalidatePath } from "next/cache";
import { isPlace, route, type Place } from "@/lib/mapbox";
import { createClient } from "@/lib/supabase/server";
import { PURPOSES } from "@/lib/trip-purposes";
import { getViewer, type Viewer } from "@/lib/viewer";

/*
 * Trips from the web console: a technician logs a trip by hand or from a
 * map route, fixes or deletes their own trips, and finishes one that's on
 * the road. Writes run as the signed-in person, so row-level security
 * keeps everyone to their own trips (the database sets the driver, the
 * dates and the distance). Map trips: the server works the road distance
 * out again itself, so the kilometres never come from the browser.
 */

export type TripResult = { ok: true; message: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const kmOf = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
};

type Gate = { error: string } | { error?: undefined; viewer: Viewer; orgId: string; supabase: Awaited<ReturnType<typeof createClient>> };

async function gate(): Promise<Gate> {
  const viewer = await getViewer();
  if (!viewer.workspace) return { error: "Open your workspace first." };
  if (viewer.support) return { error: "Support view is read only." };
  return { viewer, orgId: viewer.workspace.id, supabase: await createClient() };
}

function friendly(err: { code?: string; message?: string }) {
  if (err.code === "42501") return "You can only change your own trips.";
  if (err.code === "23514") return err.message?.includes("ticket") ? "That ticket isn't in this workspace." : "Those numbers don't add up (arrival below the start, or over 3 000 km).";
  return "That didn't save. Try again.";
}

export async function logTrip(input: {
  method: "manual" | "route";
  km?: number | string;
  from?: Place | null;
  to?: Place | null;
  purpose: string;
  client?: string;
  note?: string;
  ticketId?: string | null;
}): Promise<TripResult> {
  const g = await gate();
  if (g.error !== undefined) return { ok: false, error: g.error };
  const purpose = text(input.purpose, 60);
  if (!PURPOSES.includes(purpose)) return { ok: false, error: "Pick what the trip was for." };
  const ticketId = input.ticketId && UUID.test(input.ticketId) ? input.ticketId : null;

  let km: number;
  let from: Place | null = null;
  let to: Place | null = null;
  if (input.method === "route") {
    if (!isPlace(input.from) || !isPlace(input.to)) return { ok: false, error: "Choose where you started and where you went." };
    from = input.from;
    to = input.to;
    const road = await route(from, to);
    if (!road) return { ok: false, error: "Couldn't find a road route between those places." };
    km = road.km;
  } else if (input.method === "manual") {
    km = kmOf(input.km);
  } else {
    return { ok: false, error: "Unknown way of logging a trip." };
  }
  if (!(km > 0 && km <= 3000)) return { ok: false, error: "The distance must be between 0 and 3 000 km." };

  const { error } = await g.supabase.from("trips").insert({
    org_id: g.orgId,
    method: input.method,
    route_km: km,
    purpose,
    client: text(input.client, 120) || null,
    note: text(input.note, 500) || null,
    ticket_id: ticketId,
    start_lat: from?.lat ?? null,
    start_lng: from?.lng ?? null,
    start_place: from?.name?.slice(0, 200) ?? null,
    end_lat: to?.lat ?? null,
    end_lng: to?.lng ?? null,
    end_place: to?.name?.slice(0, 200) ?? null,
  });
  if (error) return { ok: false, error: friendly(error) };
  revalidatePath("/mileage");
  return { ok: true, message: `${km.toLocaleString("en-ZA")} km logged.` };
}

export async function updateTrip(
  id: string,
  input: { purpose: string; client?: string; note?: string; km?: number | string; startKm?: number | string; endKm?: number | string | null },
): Promise<TripResult> {
  const g = await gate();
  if (g.error !== undefined) return { ok: false, error: g.error };
  if (!UUID.test(id)) return { ok: false, error: "Unknown trip." };
  const purpose = text(input.purpose, 60);
  if (!PURPOSES.includes(purpose)) return { ok: false, error: "Pick what the trip was for." };

  const { data: trip } = await g.supabase.from("trips").select("id, method, user_id").eq("id", id).eq("org_id", g.orgId).maybeSingle();
  if (!trip || trip.user_id !== g.viewer.id) return { ok: false, error: "You can only change your own trips." };

  const patch: Record<string, unknown> = { purpose, client: text(input.client, 120) || null, note: text(input.note, 500) || null };
  if (trip.method === "route" || trip.method === "manual") {
    const km = kmOf(input.km);
    if (!(km > 0 && km <= 3000)) return { ok: false, error: "The distance must be between 0 and 3 000 km." };
    patch.route_km = km;
  } else {
    const start = kmOf(input.startKm);
    if (!(start >= 0 && start < 10_000_000)) return { ok: false, error: "Check the starting reading." };
    patch.start_km = Math.round(start);
    if (input.endKm !== undefined && input.endKm !== null && input.endKm !== "") {
      const end = kmOf(input.endKm);
      if (!(end >= start)) return { ok: false, error: "The arrival reading can't be below the start." };
      patch.end_km = Math.round(end);
    }
  }
  const { error } = await g.supabase.from("trips").update(patch).eq("id", id);
  if (error) return { ok: false, error: friendly(error) };
  revalidatePath("/mileage");
  return { ok: true, message: "Trip updated." };
}

/** Finish a trip that's on the road (started on the phone) by typing the odometer now. */
export async function finishTrip(id: string, endKm: number | string): Promise<TripResult> {
  const g = await gate();
  if (g.error !== undefined) return { ok: false, error: g.error };
  if (!UUID.test(id)) return { ok: false, error: "Unknown trip." };
  const { data: trip } = await g.supabase.from("trips").select("id, user_id, start_km, ended_at").eq("id", id).eq("org_id", g.orgId).maybeSingle();
  if (!trip || trip.user_id !== g.viewer.id) return { ok: false, error: "You can only finish your own trips." };
  if (trip.ended_at) return { ok: false, error: "That trip is already finished." };
  const end = kmOf(endKm);
  if (!(end >= Number(trip.start_km))) return { ok: false, error: `The odometer now must be at least ${Number(trip.start_km).toLocaleString("en-ZA")}.` };
  const { error } = await g.supabase.from("trips").update({ end_km: Math.round(end), ended_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: friendly(error) };
  revalidatePath("/mileage");
  return { ok: true, message: `Arrived: ${(Math.round(end) - Number(trip.start_km)).toLocaleString("en-ZA")} km.` };
}

export async function deleteTrip(id: string): Promise<TripResult> {
  const g = await gate();
  if (g.error !== undefined) return { ok: false, error: g.error };
  if (!UUID.test(id)) return { ok: false, error: "Unknown trip." };
  const { data, error } = await g.supabase.from("trips").delete().eq("id", id).eq("user_id", g.viewer.id).select("id");
  if (error) return { ok: false, error: friendly(error) };
  if (!data?.length) return { ok: false, error: "You can only delete your own trips." };
  revalidatePath("/mileage");
  return { ok: true, message: "Trip deleted." };
}
