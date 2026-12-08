"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { TASK_COLUMNS, storedFromRow, type SmartTask, type StoredTask, type TaskPriority, type TaskTrip } from "@/lib/smart-tasks";

/*
 * The console's side of the tasks table (2026-12-07): your tasks and the
 * ones you gave, live over Realtime, and the writes, made as you through
 * the browser's Supabase client. Row-level security and the table's
 * trigger decide (only admins give tasks to others; only the giver edits a
 * given task; the person it's for ticks it off), and their messages are
 * written to be shown as they are.
 */

let seq = 0;
const DONE_KEPT_DAYS = 14;

export type TaskInput = { title: string; notes?: string | null; priority: TaskPriority; dueAtMs: number | null; remindAtMs?: number | null; ticketId: string | null; clientId?: string | null; owner: string };

const iso = (ms: number | null | undefined) => (ms === null || ms === undefined ? null : new Date(ms).toISOString());
const friendly = (e: { message?: string } | null) => (e ? (e.message && !/violates|permission denied|row-level/i.test(e.message) ? e.message : "That didn't save. Try again.") : null);

/** Your tasks and the ones you gave (open, plus anything finished in the last two weeks), live. */
export function useStoredTasks(orgId: string | undefined, me: string) {
  const [state, setState] = useState<{ org: string; list: StoredTask[]; ready: boolean }>({ org: "", list: [], ready: false });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!orgId || !me) return;
    let alive = true;
    const since = new Date(Date.now() - DONE_KEPT_DAYS * 86_400_000).toISOString();
    createClient()
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("org_id", orgId)
      .or(`done_at.is.null,done_at.gte.${since}`)
      .order("created_at", { ascending: false })
      .limit(600)
      .then(({ data }) => alive && setState({ org: orgId, list: ((data ?? []) as Record<string, unknown>[]).map(storedFromRow), ready: true }));
    return () => {
      alive = false;
    };
  }, [orgId, me, version]);

  useEffect(() => {
    if (!orgId) return;
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(`tasks-live:${orgId}:${++seq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: `org_id=eq.${orgId}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(reload, 200);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [orgId, reload]);

  const list = state.org === orgId ? state.list : [];
  /** Change a task on screen at once; the write and the live reload follow. */
  const patch = (id: string, change: Partial<StoredTask>) => setState((s) => ({ ...s, list: s.list.map((t) => (t.id === id ? { ...t, ...change } : t)) }));
  const drop = (id: string) => setState((s) => ({ ...s, list: s.list.filter((t) => t.id !== id) }));

  const actions = {
    async add(t: TaskInput): Promise<string | null> {
      if (!orgId) return "Open your workspace first.";
      const { error } = await createClient()
        .from("tasks")
        .insert({ org_id: orgId, owner: t.owner, title: t.title.trim(), notes: t.notes?.trim() || null, priority: t.priority, due_at: iso(t.dueAtMs), remind_at: iso(t.remindAtMs ?? null), ticket_id: t.ticketId, client_id: t.clientId ?? null });
      reload();
      return friendly(error);
    },
    async update(id: string, t: Omit<TaskInput, "owner">): Promise<string | null> {
      const { error } = await createClient()
        .from("tasks")
        .update({ title: t.title.trim(), notes: t.notes?.trim() || null, priority: t.priority, due_at: iso(t.dueAtMs), remind_at: iso(t.remindAtMs ?? null), ticket_id: t.ticketId, client_id: t.clientId ?? null })
        .eq("id", id);
      reload();
      return friendly(error);
    },
    async setDone(id: string, done: boolean): Promise<string | null> {
      patch(id, { doneAtMs: done ? Date.now() : null, doneBy: done ? me : null, dismissed: false });
      const { error } = await createClient().from("tasks").update({ done_at: done ? new Date().toISOString() : null, dismissed: false }).eq("id", id);
      if (error) reload();
      return friendly(error);
    },
    async remove(id: string): Promise<string | null> {
      drop(id);
      const { error } = await createClient().from("tasks").delete().eq("id", id);
      if (error) reload();
      return friendly(error);
    },
    /** A smart suggestion: keep it on your list, tick it off, or put it aside ("not now"). */
    async resolve(s: SmartTask, how: "keep" | "done" | "dismiss"): Promise<string | null> {
      if (!orgId) return "Open your workspace first.";
      const row = {
        org_id: orgId,
        owner: me,
        title: s.title.slice(0, 200),
        notes: `${s.subject}${s.why ? ` (${s.why})` : ""}`.slice(0, 2000),
        priority: s.tone === "breach" || s.tone === "risk" ? "high" : "normal",
        due_at: iso(s.dueAtMs),
        ticket_id: s.ticketId,
        client_id: s.clientId,
        smart_key: s.key,
        done_at: how === "keep" ? null : new Date().toISOString(),
        dismissed: how === "dismiss",
      };
      const optimistic: StoredTask = { id: `pending:${s.key}`, owner: me, createdBy: me, title: row.title, notes: row.notes, priority: row.priority as TaskPriority, dueAtMs: s.dueAtMs, remindAtMs: null, ticketId: s.ticketId, clientId: s.clientId, smartKey: s.key, doneAtMs: how === "keep" ? null : Date.now(), doneBy: how === "keep" ? null : me, dismissed: how === "dismiss", createdAtMs: Date.now() };
      setState((st) => ({ ...st, list: [optimistic, ...st.list] }));
      const { error } = await createClient().from("tasks").insert(row);
      reload();
      return friendly(error);
    },
  };

  return { list, ready: state.ready && state.org === orgId, reload, actions };
}

/** Your trip on the road, if there is one, live. */
export function useOpenTrip(me: string): TaskTrip | null {
  const [trip, setTrip] = useState<TaskTrip | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!me) return;
    let alive = true;
    createClient()
      .from("trips")
      .select("id, purpose, started_at")
      .eq("user_id", me)
      .is("ended_at", null)
      .maybeSingle()
      .then(({ data }) => alive && setTrip(data ? { id: String(data.id), purpose: String(data.purpose ?? "Trip"), startedAtMs: Date.parse(String(data.started_at)) } : null));
    return () => {
      alive = false;
    };
  }, [me, version]);
  useEffect(() => {
    if (!me) return;
    const supabase = createClient();
    const ch = supabase
      .channel(`open-trip:${me}:${++seq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "trips", filter: `user_id=eq.${me}` }, () => setVersion((v) => v + 1))
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [me]);
  return trip;
}
