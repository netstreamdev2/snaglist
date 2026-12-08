import { supabase } from "./supabase";
import { API_URL } from "./trips";

/**
 * Calls the web app's API with the phone's own sign-in. The server reads
 * everything as this person (RLS), so the phone holds no secrets.
 */

/** A fresh access token: refreshed first when it's about to run out (the app may have slept). */
async function token(force = false): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  if (!s) return null;
  const soon = (s.expires_at ?? 0) * 1000 - Date.now() < 60_000;
  if (force || soon) {
    const { data: fresh } = await supabase.auth.refreshSession();
    return fresh.session?.access_token ?? null;
  }
  return s.access_token;
}

/** POST JSON; an expired sign-in is refreshed once and retried, quietly. Any failure gives `fallback`. */
export async function postApi<T>(path: string, body: Record<string, unknown>, fallback: T): Promise<T> {
  try {
    for (const force of [false, true]) {
      const t = await token(force);
      if (!t) return fallback;
      const res = await fetch(`${API_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify(body),
      });
      if (res.status === 401 && !force) continue;
      return (await res.json()) as T;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/** POST a form (files); same sign-in refresh and one 401 retry. `make` builds a fresh body for each try. */
export async function postForm<T>(path: string, make: () => FormData, fallback: T): Promise<T> {
  try {
    for (const force of [false, true]) {
      const t = await token(force);
      if (!t) return fallback;
      const res = await fetch(`${API_URL}${path}`, { method: "POST", headers: { Authorization: `Bearer ${t}` }, body: make() });
      if (res.status === 401 && !force) continue;
      return (await res.json()) as T;
    }
    return fallback;
  } catch (e) {
    if (__DEV__) console.warn(`postForm ${path} failed:`, e);
    return fallback;
  }
}

/** POST JSON and keep the status too (for answers where "not set up" and "failed" differ). Network failure: status 0. */
export async function callApi<T>(path: string, body: Record<string, unknown>): Promise<{ status: number; body: T | null }> {
  try {
    for (const force of [false, true]) {
      const t = await token(force);
      if (!t) return { status: 401, body: null };
      const res = await fetch(`${API_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify(body),
      });
      if (res.status === 401 && !force) continue;
      return { status: res.status, body: (await res.json().catch(() => null)) as T | null };
    }
    return { status: 401, body: null };
  } catch {
    return { status: 0, body: null };
  }
}
