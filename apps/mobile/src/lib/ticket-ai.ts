import { useEffect, useRef, useState } from "react";
import { callApi } from "./api";
import type { Desk, Impact, Level, Since, TicketAssist, TicketDraft, Urgency, Writeup } from "./ticket-intake";

/*
 * Snag AI while a ticket is logged on the phone: the same brain as the
 * console's stage (POST /api/ai/ticket with the phone's sign-in and the
 * workspace id; read as the person, nothing saved). A quick read after
 * every pause in typing, and the write-up on request.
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

async function ask<T>(orgId: string, body: Record<string, unknown>): Promise<Answer<T>> {
  const { status, body: j } = await callApi<{ ok?: boolean; result?: T; error?: string }>("/api/ai/ticket", { ...body, orgId });
  if (status === 0) return { ok: false, error: "Snag AI couldn't be reached. Check the connection." };
  if (status === 503) return { ok: false, error: j?.error ?? "Snag AI isn't set up yet.", off: true };
  if (status >= 400 || !j?.ok || !j.result) return { ok: false, error: j?.error ?? "Snag AI couldn't help just now." };
  return { ok: true, result: j.result };
}

export type AiStatus = "idle" | "reading" | "error" | "off";

/**
 * A quick read of the notes 1.1 s after typing stops, whenever `key`
 * changes and `ready` holds. Only the newest answer counts. Once the
 * server says Snag AI isn't set up, it stops asking.
 */
export function useAssist(orgId: string | undefined, key: string, ready: boolean, payload: () => AiPayload, onRead: (r: TicketAssist) => void): AiStatus {
  const [status, setStatus] = useState<AiStatus>("idle");
  const off = useRef(false);
  const turn = useRef(0);
  const latest = useRef({ payload, onRead });
  useEffect(() => {
    latest.current = { payload, onRead };
  });
  useEffect(() => {
    if (!ready || off.current || !orgId) return;
    const mine = ++turn.current;
    const timer = setTimeout(() => {
      setStatus("reading");
      void ask<TicketAssist>(orgId, { mode: "assist", ...latest.current.payload() }).then((r) => {
        if (mine !== turn.current) return;
        if (r.ok) {
          latest.current.onRead(r.result);
          setStatus("idle");
        } else {
          if (r.off) off.current = true;
          setStatus(r.off ? "off" : "error");
        }
      });
    }, 1100);
    return () => clearTimeout(timer);
  }, [orgId, key, ready]);
  return status === "reading" && !ready ? "idle" : status;
}

/** The write-up: one at a time; asking again drops the answer of the one before. */
export function useDraft(orgId: string | undefined) {
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current++;
    },
    [],
  );

  const write = async (payload: AiPayload, style: "normal" | "shorter" | "fuller", current: { title: string; writeup: Writeup } | null): Promise<TicketDraft | null> => {
    if (!orgId) return null;
    const mine = ++turn.current;
    setWriting(true);
    setError(null);
    const r = await ask<TicketDraft>(orgId, { mode: "draft", ...payload, style, current });
    if (mine !== turn.current) return null;
    setWriting(false);
    if (!r.ok) {
      if (r.off) setOff(true);
      setError(r.error);
      return null;
    }
    return r.result;
  };
  return { writing, error, off, write, clearError: () => setError(null) };
}
