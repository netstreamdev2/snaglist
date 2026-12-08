"use client";

import { useEffect, useRef, useState } from "react";
import { useRecorder } from "@/components/chat/media";
import type { Desk, Impact, Level, Since, TicketAssist, TicketDraft, Urgency, Writeup } from "@/lib/ticket-intake";

/*
 * Snag AI while a ticket is logged (POST /api/ai/ticket, read as the person,
 * nothing saved): a quick read after every pause in typing, the write-up on
 * request, and speaking instead of typing (POST /api/ai/hear, the recording
 * is never kept).
 */

export type AiPayload = {
  desk: Desk;
  notes: string;
  symptoms: string[];
  impact: Impact | null;
  urgency: Urgency | null;
  since: Since | null;
  category: string | null;
  priority: Level;
  slaMinutes: number;
  clientId: string | null;
  siteId: string | null;
  contactId: string | null;
  assetId: string | null;
  newClient: string;
  similar: number[];
  answers: { q: string; a: string }[];
};

type Answer<T> = { ok: true; result: T } | { ok: false; error: string; off?: boolean };

async function ask<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<Answer<T>> {
  try {
    const res = await fetch("/api/ai/ticket", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; error?: string } | null;
    if (res.status === 503) return { ok: false, error: j?.error ?? "Snag AI isn't set up yet.", off: true };
    if (!res.ok || !j?.ok || !j.result) return { ok: false, error: j?.error ?? "Snag AI couldn't help just now." };
    return { ok: true, result: j.result };
  } catch (err) {
    if (signal?.aborted) throw err;
    return { ok: false, error: "Snag AI couldn't be reached. Check the connection." };
  }
}

export type AiStatus = "idle" | "reading" | "error" | "off";

/**
 * A quick read of the notes 1.1 s after typing stops, whenever `key`
 * changes and `ready` holds. Only the newest answer counts. Once the
 * server says Snag AI isn't set up, it stops asking.
 */
export function useAssist(key: string, ready: boolean, payload: () => AiPayload, onRead: (r: TicketAssist) => void) {
  const [status, setStatus] = useState<AiStatus>("idle");
  const off = useRef(false);
  const latest = useRef({ payload, onRead });
  useEffect(() => {
    latest.current = { payload, onRead };
  });
  useEffect(() => {
    if (!ready || off.current) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setStatus("reading");
      ask<TicketAssist>({ mode: "assist", ...latest.current.payload() }, ctrl.signal)
        .then((r) => {
          if (ctrl.signal.aborted) return;
          if (r.ok) {
            latest.current.onRead(r.result);
            setStatus("idle");
          } else {
            if (r.off) off.current = true;
            setStatus(r.off ? "off" : "error");
          }
        })
        .catch(() => undefined);
    }, 1100);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, ready]);
  // A read that was cut short by more typing isn't "reading" any more once there's nothing to read.
  return status === "reading" && !ready ? "idle" : status;
}

/** The write-up: one at a time; asking again cancels the one in flight. */
export function useDraft() {
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  useEffect(() => () => inFlight.current?.abort(), []);

  const write = async (payload: AiPayload, style: "normal" | "shorter" | "fuller", current: { title: string; writeup: Writeup } | null): Promise<TicketDraft | null> => {
    inFlight.current?.abort();
    const ctrl = new AbortController();
    inFlight.current = ctrl;
    setWriting(true);
    setError(null);
    try {
      const r = await ask<TicketDraft>({ mode: "draft", ...payload, style, current }, ctrl.signal);
      if (ctrl.signal.aborted) return null;
      if (!r.ok) {
        if (r.off) setOff(true);
        setError(r.error);
        return null;
      }
      return r.result;
    } catch {
      return null;
    } finally {
      if (inFlight.current === ctrl) {
        inFlight.current = null;
        setWriting(false);
      }
    }
  };
  return { writing, error, off, write, clearError: () => setError(null) };
}

/** Longest a spoken description may be. */
const SPEAK_MS = 60_000;

/**
 * Speak instead of typing: record up to a minute, then the words come back
 * as text (and an English version when it wasn't English).
 */
export function useDictation(onHeard: (h: { text: string; english: string | null; language: string | null }) => void) {
  const [hearing, setHearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heard = useRef(onHeard);
  useEffect(() => {
    heard.current = onHeard;
  });
  const recorder = useRecorder(async (r) => {
    setHearing(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("audio", new File([r.blob], `notes.${r.mime.includes("mp4") ? "m4a" : "webm"}`, { type: r.mime }));
      const res = await fetch("/api/ai/hear", { method: "POST", body: form });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; text?: string; english?: string | null; language?: string | null; error?: string } | null;
      if (!res.ok || !j?.ok || !j.text) setError(j?.error ?? "I couldn't hear that just now. Try again, or type it.");
      else heard.current({ text: j.text, english: j.english ?? null, language: j.language ?? null });
    } catch {
      setError("That didn't reach Snag AI. Check the connection.");
    } finally {
      setHearing(false);
    }
  });
  const { state, ms, stop } = recorder;
  useEffect(() => {
    if (state === "recording" && ms >= SPEAK_MS) stop();
  }, [state, ms, stop]);
  return { ...recorder, limitMs: SPEAK_MS, hearing, error, clearError: () => setError(null) };
}
