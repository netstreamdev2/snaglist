"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { logTicketWith, PRIORITIES, UUID, type LogTicketResult } from "@/lib/server/tickets-core";

/*
 * Log a ticket from the console. Everyone logs tickets; the team rules are
 * the database's (set_ticket_assignees): admins put anyone on it, everyone
 * else may only put themselves on a ticket they logged. Writes run as the
 * signed-in person, so RLS, the column grants and the ticket triggers (the
 * number, the SLA due time, the history event that notifies the phone, the
 * console and email) all apply exactly as on the phone.
 */

export type { LogTicketResult } from "@/lib/server/tickets-core";

export async function logTicket(input: {
  desk: unknown;
  title: unknown;
  details: unknown;
  category: unknown;
  priority: unknown;
  /** Who it's for: a client from the list or a new one, a site, and who called (see the ticket stage, components/tickets/intake/step-where.tsx). */
  where?: unknown;
  team: unknown;
  lead: unknown;
  /** Private: only whoever logs it, its team and these people open it. */
  private?: unknown;
  viewers?: unknown;
}): Promise<LogTicketResult> {
  const viewer = await getViewer();
  if (!viewer.workspace) return { ok: false, error: "Open your workspace first." };
  if (viewer.support) return { ok: false, error: "Support view is read only." };
  const result = await logTicketWith(await createClient(), viewer.workspace.id, input);
  if (result.ok) revalidatePath("/tickets");
  return result;
}

/* ── Working a ticket ─────────────────────────────────────────
 * Move it (status, waiting details, resolution, reopen), post an update,
 * and, for admins, change its team or priority. All run as the signed-in
 * person: RLS and the ticket guard decide (the person who logged it, the
 * people on it, or an admin move it; only admins assign and re-prioritise).
 * Support sessions are read only.
 */

export type TicketActionResult = { ok: true } | { ok: false; error: string };

const STATUSES = ["new", "in_progress", "en_route", "on_site", "waiting_client", "third_party", "done"] as const;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function workingViewer() {
  const viewer = await getViewer();
  if (!viewer.workspace) return { error: "Open your workspace first." } as const;
  if (viewer.support) return { error: "Support view is read only." } as const;
  return { viewer } as const;
}

/** The database's words are written for people; pass them on, else a plain fallback. */
const said = (message: string | undefined, fallback: string) => (message && /^(Only|Say|Write|Keep|That|Ticket)/.test(message) ? message : fallback);

export async function moveTicket(input: { ticket: unknown; status: unknown; note?: unknown; waitingOn?: unknown; waitingRef?: unknown; resolution?: unknown }): Promise<TicketActionResult> {
  const w = await workingViewer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (typeof input.ticket !== "string" || !UUID.test(input.ticket)) return { ok: false, error: "That ticket isn't valid." };
  const status = STATUSES.find((s) => s === input.status);
  if (!status) return { ok: false, error: "Choose a status." };
  const note = text(input.note, 1000);
  const waitingOn = text(input.waitingOn, 120);
  const waitingRef = text(input.waitingRef, 80);
  const resolution = text(input.resolution, 2000);
  if (status === "third_party" && !waitingOn) return { ok: false, error: "Say which third party you're waiting on." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("move_ticket", {
    _ticket: input.ticket,
    _status: status,
    _note: note || null,
    _waiting_on: waitingOn || null,
    _waiting_ref: waitingRef || null,
    _resolution: resolution || null,
  });
  if (error) return { ok: false, error: said(error.message, "That didn't save. Try again.") };
  revalidatePath("/tickets");
  return { ok: true };
}

export async function postTicketUpdate(input: { ticket: unknown; body: unknown }): Promise<TicketActionResult> {
  const w = await workingViewer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (typeof input.ticket !== "string" || !UUID.test(input.ticket)) return { ok: false, error: "That ticket isn't valid." };
  const body = text(input.body, 2000);
  if (!body) return { ok: false, error: "Write the update first." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_ticket_update", { _ticket: input.ticket, _body: body });
  if (error) return { ok: false, error: said(error.message, "That update didn't post. Try again.") };
  return { ok: true };
}

export async function setTicketTeam(input: { ticket: unknown; team: unknown; lead: unknown }): Promise<TicketActionResult> {
  const w = await workingViewer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (typeof input.ticket !== "string" || !UUID.test(input.ticket)) return { ok: false, error: "That ticket isn't valid." };
  const team = Array.isArray(input.team) ? [...new Set(input.team.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 12) : [];
  const lead = typeof input.lead === "string" && team.includes(input.lead) ? input.lead : (team[0] ?? null);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ticket_assignees", { _ticket: input.ticket, _people: team, _lead: lead });
  if (error) return { ok: false, error: said(error.message, "The team didn't save. Try again.") };
  revalidatePath("/tickets");
  return { ok: true };
}

export async function setTicketPriority(input: { ticket: unknown; priority: unknown }): Promise<TicketActionResult> {
  const w = await workingViewer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (w.viewer.role !== "admin") return { ok: false, error: "Only admins change the priority." };
  if (typeof input.ticket !== "string" || !UUID.test(input.ticket)) return { ok: false, error: "That ticket isn't valid." };
  const priority = PRIORITIES.find((p) => p === input.priority);
  if (!priority) return { ok: false, error: "Choose a priority." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("tickets").update({ priority }).eq("id", input.ticket).select("id");
  if (error || !data?.length) return { ok: false, error: said(error?.message, "The priority didn't save.") };
  revalidatePath("/tickets");
  return { ok: true };
}

/**
 * Make a ticket private or not, and choose who else may open it. Whoever
 * logged it, or an admin who can open it; the database checks again
 * (set_ticket_privacy) and records it in the ticket's history.
 */
export async function setTicketPrivacy(ticketId: unknown, makePrivate: unknown, viewers: unknown): Promise<TicketActionResult> {
  const w = await workingViewer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (typeof ticketId !== "string" || !UUID.test(ticketId)) return { ok: false, error: "That ticket wasn't found." };
  const list = Array.isArray(viewers) ? [...new Set(viewers.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 30) : [];
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ticket_privacy", { _ticket: ticketId, _private: makePrivate === true, _viewers: list });
  if (error) return { ok: false, error: said(error.message, "That didn't save. Try again.") };
  revalidatePath("/tickets");
  return { ok: true };
}
