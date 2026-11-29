import type { AiActResult, AiAnswer, AiCard, AiTurn } from "./ai-types";
import { supabase } from "./supabase";
import { API_URL } from "./trips";

/**
 * Snag AI on the phone: the same assistant as the console, through the web
 * app's /api/ai with the phone's own sign-in. Everything it reads runs as
 * this person (RLS), and it changes nothing until they confirm a card.
 */

async function post<T>(path: string, body: Record<string, unknown>, fallback: T): Promise<T> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return fallback;
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export const askAi = (orgId: string, turns: AiTurn[], context: { ticket?: string; page?: string } = {}) =>
  post<AiAnswer>("/api/ai", { orgId, turns: turns.map(({ role, text }) => ({ role, text })), context }, { ok: false, error: "Couldn't reach Snag AI. Check the connection and try again." });

export const actAi = (orgId: string, card: Extract<AiCard, { type: "proposal" }>) =>
  post<AiActResult>("/api/ai/act", { orgId, kind: card.kind, payload: card.payload }, { ok: false, error: "That didn't go through. Try again." });
