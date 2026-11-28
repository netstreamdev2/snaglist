import type { Role } from "./session";
import { fromRow, PRIORITY, STATUS, type Desk, type Priority, type Status, type Ticket } from "./tickets";
import { supabase } from "./supabase";

/*
 * Real data for the phone app, read and written as the signed-in person.
 * Row-level security, column grants and the database functions decide
 * what goes through, exactly as on the web: the app holds no secrets.
 */

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });
export const fmt = (iso: string) => when.format(new Date(iso));

/* ── People ─────────────────────────────────────────────────── */

export type Person = { id: string; name: string; role: Role; title: string | null; management: boolean; joined: string };

export async function loadPeople(orgId: string): Promise<{ people: Person[]; managementTitles: string[] }> {
  const [members, titles] = await Promise.all([
    supabase.from("memberships").select("user_id, role, title, created_at").eq("org_id", orgId).order("created_at"),
    supabase.from("job_titles").select("name, is_management").eq("org_id", orgId),
  ]);
  const ids = (members.data ?? []).map((m) => m.user_id as string);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const managementTitles = (titles.data ?? []).filter((t) => t.is_management).map((t) => t.name as string);
  const people = (members.data ?? [])
    .map((m) => ({
      id: m.user_id as string,
      name: (profiles ?? []).find((p) => p.id === m.user_id)?.full_name ?? "Unnamed",
      role: m.role as Role,
      title: (m.title as string | null) ?? null,
      management: Boolean(m.title && managementTitles.includes(m.title)),
      joined: new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" }).format(new Date(m.created_at)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { people, managementTitles };
}

/* ── Support access (admins) ───────────────────────────────── */

export type Grant = { id: string; reason: string; includeChat: boolean; startsIso: string; expiresIso: string; grantedBy: string };
export type Request = { id: string; requesterName: string; reason: string; hours: number; includeChat: boolean; createdIso: string };

export async function loadSupport(orgId: string): Promise<{ live: Grant | null; request: Request | null }> {
  const now = new Date().toISOString();
  const [g, r] = await Promise.all([
    supabase.from("support_grants").select("id, reason, include_chat, starts_at, expires_at, granted_by").eq("org_id", orgId).is("revoked_at", null).lte("starts_at", now).gt("expires_at", now).order("expires_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("support_requests").select("id, requester_name, reason, hours, include_chat, created_at, expires_at").eq("org_id", orgId).eq("status", "open").gt("expires_at", now).limit(1).maybeSingle(),
  ]);
  let grantedBy = "An admin";
  if (g.data?.granted_by) {
    const { data } = await supabase.from("profiles").select("full_name").eq("id", g.data.granted_by).maybeSingle();
    grantedBy = data?.full_name ?? grantedBy;
  }
  return {
    live: g.data ? { id: g.data.id, reason: g.data.reason, includeChat: g.data.include_chat, startsIso: g.data.starts_at, expiresIso: g.data.expires_at, grantedBy } : null,
    request: r.data ? { id: r.data.id, requesterName: r.data.requester_name, reason: r.data.reason, hours: r.data.hours, includeChat: r.data.include_chat, createdIso: r.data.created_at } : null,
  };
}

/** Approve (up to what was asked, chat only if asked) or decline. The database enforces both. */
export async function answerRequest(id: string, approve: boolean, hours?: number, includeChat?: boolean) {
  const { error } = await supabase.rpc("answer_support_request", approve ? { _request: id, _approve: true, _hours: hours, _include_chat: includeChat } : { _request: id, _approve: false });
  return error ? "That didn't go through. It may already have been answered." : null;
}

export async function endAccess(orgId: string, me: string) {
  const now = new Date().toISOString();
  const { error } = await supabase.from("support_grants").update({ revoked_at: now, revoked_by: me }).eq("org_id", orgId).is("revoked_at", null).gt("expires_at", now);
  return error ? "That didn't go through. Try again." : null;
}

/* ── Alerts: the workspace's audit trail (admins) ──────────── */

export type Alert = { id: string; action: string; who: string; text: string; at: string };

export async function loadAlerts(orgId: string): Promise<Alert[]> {
  const { data } = await supabase.from("audit_events").select("id, actor, action, subject_user, subject_email, detail, at").eq("org_id", orgId).order("at", { ascending: false }).limit(40);
  const rows = data ?? [];
  const ids = [...new Set(rows.flatMap((e) => [e.actor, e.subject_user]).filter((x): x is string => Boolean(x)))];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nameOf = (id: string | null) => (id ? ((profiles ?? []).find((p) => p.id === id)?.full_name ?? "Someone") : "Snaglist");
  return rows.map((e) => {
    const d = (e.detail ?? {}) as Record<string, string>;
    const subject = e.subject_user ? nameOf(e.subject_user) : (e.subject_email ?? "");
    const supportName = d.by ?? "Snaglist support";
    const map: Record<string, [string, string]> = {
      "member.added": [subject, `joined as ${d.role === "admin" ? "Admin" : "User"}${d.title ? ` · ${d.title}` : ""}`],
      "member.role_changed": [nameOf(e.actor), `changed ${subject}'s role to ${d.to ?? d.role ?? ""}`],
      "member.title_changed": [nameOf(e.actor), `set ${subject}'s title to ${d.to ?? d.title ?? ""}`],
      "member.removed": [nameOf(e.actor), `removed ${subject}`],
      "invite.sent": [nameOf(e.actor), `invited ${subject}`],
      "invite.withdrawn": [nameOf(e.actor), `withdrew the invite for ${subject}`],
      "support.requested": [supportName, `asked for support access: “${d.reason ?? ""}”`],
      "support.granted": [nameOf(e.actor), `opened support access: “${d.reason ?? ""}”`],
      "support.declined": [nameOf(e.actor), "declined Snaglist support's request"],
      "support.withdrawn": [supportName, "withdrew their request"],
      "support.ended": [nameOf(e.actor), "ended support access"],
      "support.viewed": [supportName, `(support) viewed ${d.what ?? "the workspace"}`],
      "title.management_on": [nameOf(e.actor), `marked ${d.title ?? ""} as management`],
      "title.management_off": [nameOf(e.actor), `unmarked ${d.title ?? ""} as management`],
    };
    const [who, text] = map[e.action] ?? [nameOf(e.actor), e.action];
    return { id: String(e.id), action: e.action as string, who, text, at: fmt(e.at) };
  });
}

/* ── Directory: names for ids, cached briefly ──────────────── */

let directory: { orgId: string; at: number; people: Map<string, Person> } | null = null;

export async function loadDirectory(orgId: string, fresh = false): Promise<Map<string, Person>> {
  if (!fresh && directory && directory.orgId === orgId && Date.now() - directory.at < 60_000) return directory.people;
  const { people } = await loadPeople(orgId);
  directory = { orgId, at: Date.now(), people: new Map(people.map((p) => [p.id, p])) };
  return directory.people;
}

/* ── Tickets ────────────────────────────────────────────────── */

const TICKET_COLS = "id, number, title, details, desk, priority, category, status, client, site, assignee, created_by, created_at, updated_at, sla_due_at, sla_paused_at, closed_at, sla_met, ticket_assignees(user_id, is_lead)";

export async function loadTickets(orgId: string): Promise<Ticket[]> {
  const { data } = await supabase.from("tickets").select(TICKET_COLS).eq("org_id", orgId).order("sla_due_at", { ascending: true }).limit(500);
  return (data ?? []).map(fromRow);
}

export type TicketEvent = { id: string; kind: string; actor: string | null; detail: Record<string, unknown>; at: string };

export async function loadTicket(id: string): Promise<{ ticket: Ticket | null; events: TicketEvent[] }> {
  const [t, e] = await Promise.all([
    supabase.from("tickets").select(TICKET_COLS).eq("id", id).maybeSingle(),
    supabase.from("ticket_events").select("id, kind, actor, detail, at").eq("ticket_id", id).order("at", { ascending: false }).limit(50),
  ]);
  return {
    ticket: t.data ? fromRow(t.data) : null,
    events: (e.data ?? []).map((x) => ({ id: String(x.id), kind: x.kind as string, actor: (x.actor as string | null) ?? null, detail: (x.detail ?? {}) as Record<string, unknown>, at: x.at as string })),
  };
}

function ticketError(err: { code?: string; message?: string }) {
  if (err.message?.includes("Only admins") || err.message?.includes("Only the person")) return err.message;
  if (err.message?.includes("isn't in this workspace")) return "That person isn't in this workspace.";
  if (err.code === "23514") return "Check the title (3 to 140 characters) and the other fields.";
  if (err.code === "42501") return "You don't have access to do that.";
  return "That didn't save. Check your connection and try again.";
}

export type NewTicket = { orgId: string; title: string; details: string; desk: Desk; priority: Priority; category: string | null; client: string; site: string; team: string[]; lead: string | null };

export async function createTicket(input: NewTicket): Promise<{ id: string; number: number; warning?: string } | { error: string }> {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (title.length < 3 || title.length > 140) return { error: "Give it a title of 3 to 140 characters." };
  const clean = (v: string) => (v.trim() ? v.trim().slice(0, 120) : null);
  const { data, error } = await supabase
    .from("tickets")
    .insert({ org_id: input.orgId, title, details: input.details.trim().slice(0, 4000), desk: input.desk, priority: input.priority, category: input.category, client: clean(input.client), site: clean(input.site) })
    .select("id, number")
    .single();
  if (error || !data) return { error: ticketError(error ?? {}) };
  // Then the team, in one go (the database checks who may put whom on it).
  if (input.team.length) {
    const err = await setTeam(data.id as string, input.team, input.lead);
    if (err) return { id: data.id as string, number: data.number as number, warning: `The ticket is logged, but the team didn't save: ${err}` };
  }
  return { id: data.id as string, number: data.number as number };
}

/** Sets everyone on a ticket at once; the lead must be one of them (defaults to the first). */
export async function setTeam(ticketId: string, people: string[], lead: string | null): Promise<string | null> {
  const { error } = await supabase.rpc("set_ticket_assignees", { _ticket: ticketId, _people: people, _lead: lead });
  if (!error) return null;
  if (error.message?.includes("Only admins")) return error.message;
  if (error.message?.includes("isn't in this workspace")) return "Someone in that list isn't in this workspace.";
  if (error.message?.includes("too many")) return "That's too many people for one ticket (12 at most).";
  return "The team didn't save. Try again.";
}

export async function updateTicket(id: string, patch: Partial<{ status: Status; priority: Priority; category: string }>): Promise<string | null> {
  const { error, count } = await supabase.from("tickets").update(patch, { count: "exact" }).eq("id", id);
  if (error) return ticketError(error);
  return count ? null : "You don't have access to change this ticket.";
}

/* ── Home alerts: what changed on tickets that concern you ─── */

export type HomeAlert = { id: string; kind: string; ticketId: string; number: number; title: string; who: string; text: string; at: string };

export async function loadHomeAlerts(orgId: string, me: string, isAdmin: boolean): Promise<HomeAlert[]> {
  const [{ data: events }, { data: onIt }, { data: loggedByMe }, people] = await Promise.all([
    supabase.from("ticket_events").select("id, ticket_id, kind, actor, detail, at").eq("org_id", orgId).order("at", { ascending: false }).limit(60),
    supabase.from("tickets").select("id, ticket_assignees!inner(user_id)").eq("org_id", orgId).eq("ticket_assignees.user_id", me),
    supabase.from("tickets").select("id").eq("org_id", orgId).eq("created_by", me),
    loadDirectory(orgId),
  ]);
  const myTickets = new Set([...(onIt ?? []), ...(loggedByMe ?? [])].map((t) => t.id as string));
  const name = (id: unknown) => (typeof id === "string" ? (people.get(id)?.name.split(" ")[0] ?? "Someone") : "Snaglist");
  const logged: Record<Desk, string> = { support: "a customer call", field: "a site visit", dev: "a bug" };
  return (events ?? [])
    .filter((e) => (e.actor as string | null) !== me)
    .filter((e) => isAdmin || myTickets.has(e.ticket_id as string) || ((e.detail as Record<string, unknown>)?.added as string[] | undefined)?.includes(me))
    .slice(0, 20)
    .map((e) => {
      const d = (e.detail ?? {}) as Record<string, unknown>;
      const who = name(e.actor);
      const text =
        e.kind === "created"
          ? `logged ${logged[d.desk as Desk] ?? "a ticket"}`
          : e.kind === "assigned"
            ? (() => {
                const added = (d.added as string[] | undefined) ?? (d.to ? [d.to as string] : []);
                const removed = (d.removed as string[] | undefined) ?? [];
                if (added.includes(me)) return added.length > 1 ? `put you and ${added.filter((x) => x !== me).map(name).join(", ")} on it` : "put you on it";
                if (added.length) return `put ${added.map(name).join(", ")} on it`;
                if (removed.length) return `took ${removed.map(name).join(", ")} off it`;
                return d.lead ? `made ${name(d.lead)} the lead` : "changed the team";
              })()
            : e.kind === "status"
              ? `moved it to ${STATUS[d.to as Status] ?? d.to}${d.to === "done" ? (d.sla_met === false ? " · SLA missed" : " · SLA met") : ""}`
              : e.kind === "priority"
                ? `made it ${PRIORITY[d.to as Priority]?.label ?? d.to}`
                : e.kind === "attachment"
                  ? d.what === "voice"
                    ? "added a voice note"
                    : "added a photo"
                  : e.kind;
      return { id: String(e.id), kind: e.kind as string, ticketId: e.ticket_id as string, number: d.number as number, title: d.title as string, who, text, at: e.at as string };
    });
}

/* ── Chat ───────────────────────────────────────────────────── */

export type Channel = { id: string; name: string; topic: string | null; last: { body: string; author: string | null; at: string } | null };
export type Message = { id: string; author: string | null; body: string; at: string };

export async function loadChannels(orgId: string): Promise<Channel[]> {
  const { data } = await supabase.from("chat_channels").select("id, name, topic").eq("org_id", orgId).order("name");
  const channels = data ?? [];
  const lasts = await Promise.all(channels.map((c) => supabase.from("chat_messages").select("body, author, created_at").eq("channel_id", c.id).order("created_at", { ascending: false }).limit(1).maybeSingle()));
  const order = ["general", "support", "field", "dev"];
  return channels
    .map((c, i) => ({ id: c.id as string, name: c.name as string, topic: (c.topic as string | null) ?? null, last: lasts[i]?.data ? { body: lasts[i]!.data!.body as string, author: (lasts[i]!.data!.author as string | null) ?? null, at: lasts[i]!.data!.created_at as string } : null }))
    .sort((a, b) => (order.indexOf(a.name) + 99) % 99 - ((order.indexOf(b.name) + 99) % 99) || a.name.localeCompare(b.name));
}

export async function loadMessages(channelId: string): Promise<Message[]> {
  const { data } = await supabase.from("chat_messages").select("id, author, body, created_at").eq("channel_id", channelId).order("created_at", { ascending: false }).limit(200);
  return (data ?? []).map((m) => ({ id: m.id as string, author: (m.author as string | null) ?? null, body: m.body as string, at: m.created_at as string }));
}

export async function sendMessage(orgId: string, channelId: string, body: string): Promise<string | null> {
  const text = body.trim();
  if (!text) return null;
  const { error } = await supabase.from("chat_messages").insert({ org_id: orgId, channel_id: channelId, body: text.slice(0, 4000) });
  return error ? "Message not sent. Check your connection." : null;
}

/* ── Ticket setup: categories and SLA times (per workspace) ── */

export async function loadTicketSetup(orgId: string): Promise<{ categories: string[]; minutes: Record<Priority, number> }> {
  const [c, p] = await Promise.all([
    supabase.from("ticket_categories").select("name").eq("org_id", orgId).order("name"),
    supabase.from("sla_policies").select("priority, minutes").eq("org_id", orgId),
  ]);
  const minutes = Object.fromEntries(Object.entries(PRIORITY).map(([k, v]) => [k, v.minutes])) as Record<Priority, number>;
  for (const row of p.data ?? []) minutes[row.priority as Priority] = row.minutes as number;
  return { categories: (c.data ?? []).map((x) => x.name as string), minutes };
}

/* ── Photos and voice notes ─────────────────────────────────── */

export type Attachment = { id: string; kind: "photo" | "voice"; url: string | null; durationMs: number | null; by: string | null; at: string };
export type LocalFile = { uri: string; kind: "photo" | "voice"; durationMs?: number; mime: string };

/** Uploads a photo or voice note to the ticket's private folder, then records it on the ticket. */
export async function attachFile(orgId: string, ticketId: string, file: LocalFile): Promise<string | null> {
  const ext = file.kind === "photo" ? (file.mime.includes("png") ? "png" : "jpg") : "m4a";
  const path = `${orgId}/${ticketId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    const body = await (await fetch(file.uri)).arrayBuffer();
    const up = await supabase.storage.from("ticket-files").upload(path, body, { contentType: file.mime, upsert: false });
    if (up.error) return file.kind === "photo" ? "A photo didn't upload." : "The voice note didn't upload.";
    const { error } = await supabase.from("ticket_attachments").insert({ org_id: orgId, ticket_id: ticketId, kind: file.kind, path, duration_ms: file.durationMs ?? null });
    return error ? "Uploaded, but it couldn't be added to the ticket." : null;
  } catch {
    return "Couldn't read the file to upload it.";
  }
}

/** A ticket's photos and voice notes, with short-lived private links. */
export async function loadAttachments(ticketId: string): Promise<Attachment[]> {
  const { data } = await supabase.from("ticket_attachments").select("id, kind, path, duration_ms, created_by, created_at").eq("ticket_id", ticketId).order("created_at");
  const rows = data ?? [];
  if (!rows.length) return [];
  const { data: signed } = await supabase.storage.from("ticket-files").createSignedUrls(rows.map((r) => r.path as string), 3600);
  return rows.map((r) => ({
    id: r.id as string,
    kind: r.kind as "photo" | "voice",
    url: signed?.find((x) => x.path === r.path)?.signedUrl ?? null,
    durationMs: (r.duration_ms as number | null) ?? null,
    by: (r.created_by as string | null) ?? null,
    at: r.created_at as string,
  }));
}
