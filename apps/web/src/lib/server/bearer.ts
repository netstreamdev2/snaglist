import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * For API routes the phone calls with its own sign-in: checks the
 * Supabase access token in `Authorization: Bearer …` and returns a client
 * that acts as that person, so row-level security applies to every read.
 */
export async function personFromBearer(request: Request): Promise<{ userId: string; supabase: SupabaseClient } | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 4096) return null;
  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return { userId: data.user.id, supabase };
}

/** A small per-person limit per minute (per server instance; enough to stop runaway loops). */
const hits = new Map<string, number[]>();
export function allow(key: string, perMinute: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= perMinute) return false;
  recent.push(now);
  hits.set(key, recent);
  return true;
}
