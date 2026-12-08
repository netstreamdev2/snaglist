import { useCallback, useEffect, useState } from "react";
import { callApi } from "./api";
import { TASK_COLUMNS, storedFromRow, type DayPlan, type PlanItem, type SmartTask, type StoredTask, type TaskPriority } from "./smart-tasks";
import { supabase, topic } from "./supabase";

/*
 * The phone's side of the tasks table (2026-12-07), the same as the
 * console's lib/tasks-live.ts: your tasks and the ones you gave, live over
 * Realtime, written as you. Row-level security and the table's trigger
 * decide (only admins give tasks to others; only the giver edits a given
 * task; the person it's for ticks it off).
 */

const DONE_KEPT_DAYS = 14;

export type TaskInput = { title: string; notes?: string | null; priority: TaskPriority; dueAtMs: number | null; remindAtMs?: number | null; ticketId: string | null; clientId?: string | null; owner: string };

const iso = (ms: number | null | undefined) => (ms === null || ms === undefined ? null : new Date(ms).toISOString());
const friendly = (e: { message?: string } | null) => (e ? (e.message && !/violates|permission denied|row-level/i.test(e.message) ? e.message : "That didn't save. Try again.") : null);

/** Your tasks and the ones you gave (open, plus anything finished in the last two weeks), live. */
export function useStoredTasks(orgId: string | undefined, me: string | undefined) {
  const [state, setState] = useState<{ org: string; list: StoredTask[]; ready: boolean }>({ org: "", list: [], ready: false });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!orgId || !me) return;
    let alive = true;
    const since = new Date(Date.now() - DONE_KEPT_DAYS * 86_400_000).toISOString();
    supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("org_id", orgId)
      .or(`done_at.is.null,done_at.gte.${since}`)
      .order("created_at", { ascending: false })
      .limit(600)
      .then(({ data }) => {
        if (alive) setState({ org: orgId, list: ((data ?? []) as Record<string, unknown>[]).map(storedFromRow), ready: true });
      });
    return () => {
      alive = false;
    };
  }, [orgId, me, version]);

  useEffect(() => {
    if (!orgId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(topic(`tasks:${orgId}`))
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
  const patch = (id: string, change: Partial<StoredTask>) => setState((s) => ({ ...s, list: s.list.map((t) => (t.id === id ? { ...t, ...change } : t)) }));
  const drop = (id: string) => setState((s) => ({ ...s, list: s.list.filter((t) => t.id !== id) }));

  const actions = {
    async add(t: TaskInput): Promise<string | null> {
      if (!orgId) return "Open your workspace first.";
      const { error } = await supabase
        .from("tasks")
        .insert({ org_id: orgId, owner: t.owner, title: t.title.trim(), notes: t.notes?.trim() || null, priority: t.priority, due_at: iso(t.dueAtMs), remind_at: iso(t.remindAtMs ?? null), ticket_id: t.ticketId, client_id: t.clientId ?? null });
      reload();
      return friendly(error);
    },
    async update(id: string, t: Omit<TaskInput, "owner">): Promise<string | null> {
      const { error } = await supabase
        .from("tasks")
        .update({ title: t.title.trim(), notes: t.notes?.trim() || null, priority: t.priority, due_at: iso(t.dueAtMs), remind_at: iso(t.remindAtMs ?? null), ticket_id: t.ticketId, client_id: t.clientId ?? null })
        .eq("id", id);
      reload();
      return friendly(error);
    },
    async setDone(id: string, done: boolean): Promise<string | null> {
      patch(id, { doneAtMs: done ? Date.now() : null, doneBy: done ? (me ?? null) : null, dismissed: false });
      const { error } = await supabase.from("tasks").update({ done_at: done ? new Date().toISOString() : null, dismissed: false }).eq("id", id);
      if (error) reload();
      return friendly(error);
    },
    async remove(id: string): Promise<string | null> {
      drop(id);
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) reload();
      return friendly(error);
    },
    /** A smart suggestion: keep it on your list, tick it off, or put it aside ("not now"). */
    async resolve(s: SmartTask, how: "keep" | "done" | "dismiss"): Promise<string | null> {
      if (!orgId || !me) return "Open your workspace first.";
      const priority: TaskPriority = s.tone === "breach" || s.tone === "risk" ? "high" : "normal";
      const notes = `${s.subject}${s.why ? ` (${s.why})` : ""}`.slice(0, 2000);
      const optimistic: StoredTask = { id: `pending:${s.key}`, owner: me, createdBy: me, title: s.title.slice(0, 200), notes, priority, dueAtMs: s.dueAtMs, remindAtMs: null, ticketId: s.ticketId, clientId: s.clientId, smartKey: s.key, doneAtMs: how === "keep" ? null : Date.now(), doneBy: how === "keep" ? null : me, dismissed: how === "dismiss", createdAtMs: Date.now() };
      setState((st) => ({ ...st, list: [optimistic, ...st.list] }));
      const { error } = await supabase.from("tasks").insert({
        org_id: orgId,
        owner: me,
        title: optimistic.title,
        notes,
        priority,
        due_at: iso(s.dueAtMs),
        ticket_id: s.ticketId,
        client_id: s.clientId,
        smart_key: s.key,
        done_at: how === "keep" ? null : new Date().toISOString(),
        dismissed: how === "dismiss",
      });
      reload();
      return friendly(error);
    },
  };

  return { list, ready: state.ready && state.org === orgId, reload, actions };
}

/** Snag AI's "Plan my day": it orders your tasks and says why; nothing is saved. */
export async function planMyDay(orgId: string, items: PlanItem[]): Promise<{ plan: DayPlan } | { error: string }> {
  const res = await callApi<{ ok: boolean; plan?: DayPlan; error?: string }>("/api/ai/tasks", { orgId, items });
  if (res.body?.ok && res.body.plan) return { plan: res.body.plan };
  if (res.status === 0) return { error: "Snag AI couldn't be reached. Check your connection and try again." };
  return { error: res.body?.error ?? "Snag AI couldn't plan your day just now. Try again in a moment." };
}
