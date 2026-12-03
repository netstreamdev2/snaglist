import type { AiActResult, AiAnswer, AiCard, AiTurn } from "./ai-types";
import { File } from "expo-file-system";
import { postApi, postForm } from "./api";

/**
 * Snag AI on the phone: the same assistant as the console, through the web
 * app's /api/ai with the phone's own sign-in. Everything it reads runs as
 * this person (RLS), and it changes nothing until they confirm a card.
 */

export const askAi = (orgId: string, turns: (AiTurn & { voice?: { english: string | null } })[], context: { ticket?: string; page?: string } = {}) =>
  postApi<AiAnswer>("/api/ai", { orgId, turns: turns.map(({ role, text, voice }) => ({ role, text: voice?.english || text })), context }, { ok: false, error: "Couldn't reach Snag AI. Check the connection and try again." });

export const actAi = (orgId: string, card: Extract<AiCard, { type: "proposal" }>) =>
  postApi<AiActResult>("/api/ai/act", { orgId, kind: card.kind, payload: card.payload }, { ok: false, error: "That didn't go through. Try again." });

export type Heard = { ok: true; text: string; english: string | null; language: string | null } | { ok: false; error: string };

/** What you said to Snag AI: the recording is transcribed by the web app and never kept. */
export const hearAi = (orgId: string, uri: string) =>
  postForm<Heard>(
    "/api/ai/hear",
    () => {
      const form = new FormData();
      form.append("orgId", orgId);
      // Expo's fetch takes expo-file-system Files in a form (not React Native's { uri } parts).
      form.append("audio", new File(uri), "snag-ai.m4a");
      return form;
    },
    { ok: false, error: "Couldn't reach Snag AI. Check the connection and try again." },
  );
