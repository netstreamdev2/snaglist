import type { AiActResult, AiAnswer, AiCard, AiTurn } from "./ai-types";
import { supabase } from "./supabase";
import { API_URL } from "./trips";

/**
 * Snag AI on the phone: the same assistant as the console, through the web
 * app's /api/ai with the phone's own sign-in. Everything it reads runs as
 * this person (RLS), and it changes nothing until they confirm a card.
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

async function post<T>(path: string, body: Record<string, unknown>, fallback: T): Promise<T> {
  try {
    for (const force of [false, true]) {
      const t = await token(force);
      if (!t) return fallback;
      const res = await fetch(`${API_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify(body),
      });
      // An expired sign-in: refresh it once and try again, quietly.
      if (res.status === 401 && !force) continue;
      return (await res.json()) as T;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export const askAi = (orgId: string, turns: AiTurn[], context: { ticket?: string; page?: string } = {}) =>
  post<AiAnswer>("/api/ai", { orgId, turns: turns.map(({ role, text }) => ({ role, text })), context }, { ok: false, error: "Couldn't reach Snag AI. Check the connection and try again." });

export const actAi = (orgId: string, card: Extract<AiCard, { type: "proposal" }>) =>
  post<AiActResult>("/api/ai/act", { orgId, kind: card.kind, payload: card.payload }, { ok: false, error: "That didn't go through. Try again." });
