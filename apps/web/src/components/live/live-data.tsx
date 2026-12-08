"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localTime } from "@/lib/local-time";
import type { Person, Ticket } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";

/*
 * The workspace's real tickets and people, shared with every component
 * under the workspace layout. Outside it the context is empty.
 *
 * Live: whenever a ticket, its team or its history changes anywhere (the
 * phone, another browser), Supabase Realtime tells us and the page
 * re-reads from the server. SLA minutes are recomputed from the real due
 * times every 30 seconds; the big countdown ticks every second on its own.
 */

/** Who's looking: their id, whether they're an admin, and whether they may change anything (support views never). */
export type LiveViewer = { id: string; isAdmin: boolean; readOnly: boolean };
type Live = { tickets: Ticket[]; people: Record<string, Person>; now: string; nowMs: number; live: boolean; viewer: LiveViewer; hiddenPrivate?: { open: number; total: number } };

const LiveContext = createContext<Live>({ tickets: [], people: {}, now: localTime(0), nowMs: 0, live: false, viewer: { id: "", isAdmin: false, readOnly: true } });

export const useLive = () => useContext(LiveContext);
export const usePeople = () => useContext(LiveContext).people;

/** Epoch ms, ticking every `every` ms. Only for components that truly need it (the SLA countdown). */
export function useClock(every = 1000) {
  const { live, nowMs } = useLive();
  const [ms, setMs] = useState(nowMs);
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setMs(Date.now()), every);
    return () => window.clearInterval(id);
  }, [live, every]);
  return live ? ms : nowMs;
}

/** Minutes left on a ticket's SLA right now (paused clocks stand still). */
export function minutesLeft(t: Ticket, nowMs: number) {
  if (t.dueAtMs === undefined) return t.slaMinutesLeft;
  return Math.round((t.dueAtMs - (t.pausedAtMs ?? nowMs)) / 60000);
}

export function LiveDataProvider({ data, orgId, viewer, children }: { data: { tickets: Ticket[]; people: Record<string, Person>; nowMs: number; hiddenPrivate?: { open: number; total: number } }; orgId: string; viewer: LiveViewer; children: ReactNode }) {
  const router = useRouter();
  const [nowMs, setNowMs] = useState(data.nowMs);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Anything that changes tickets in this workspace re-reads the page (batched).
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => router.refresh(), 250);
    };
    const filter = `org_id=eq.${orgId}`;
    const channel = supabase
      .channel(`live-tickets:${orgId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_assignees", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_viewers", filter }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter }, refresh)
      .subscribe();
    return () => {
      window.clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [orgId, router]);

  const value = useMemo<Live>(
    () => ({
      tickets: data.tickets.map((t) => (t.dueAtMs !== undefined && !t.closedAt ? { ...t, slaMinutesLeft: minutesLeft(t, nowMs) } : t)),
      people: data.people,
      now: localTime(nowMs),
      nowMs,
      live: true,
      viewer,
      hiddenPrivate: data.hiddenPrivate,
    }),
    [data, nowMs, viewer],
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
