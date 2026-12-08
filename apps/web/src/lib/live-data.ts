import { avatarUrl } from "@/lib/server/avatar";
import { createClient } from "@/lib/supabase/server";
import { localTime } from "@/lib/local-time";
import type { Level, Person, Ticket, TicketStatus } from "@/lib/mock-data";

/*
 * Real tickets and people for the web, read as the signed-in person
 * through row-level security (the same tables the phone uses), turned
 * into the shape the dashboard's components already draw. Times become
 * local Johannesburg strings ("YYYY-MM-DDTHH:mm"), like the demo data.
 */

const STATUS: Record<string, TicketStatus> = { new: "new", in_progress: "in_progress", en_route: "en_route", on_site: "on_site", waiting_client: "waiting", third_party: "third_party", done: "done" };
const PRIORITY: Record<Level, 1 | 2 | 3> = { immediate: 1, urgent: 1, high: 2, medium: 3, low: 3 };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

function ago(fromMs: number, nowMs: number) {
  const m = Math.max(0, Math.round((nowMs - fromMs) / 60000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

type Row = {
  id: string;
  number: number;
  title: string;
  details: string;
  desk: Ticket["desk"];
  priority: Level;
  category: string | null;
  status: string;
  client: string | null;
  site: string | null;
  assignee: string | null;
  created_by: string | null;
  created_at: string;
  sla_due_at: string;
  sla_paused_at: string | null;
  closed_at: string | null;
  sla_met: boolean | null;
  waiting_on: string | null;
  waiting_ref: string | null;
  waiting_since: string | null;
  sla_paused_total: string | null;
  resolution: string | null;
  closed_by: string | null;
  reopened_at: string | null;
  reopen_count: number | null;
  client_id: string | null;
  site_id: string | null;
  contact_id: string | null;
  contact: { name: string; role: string | null; phone: string | null; email: string | null } | null;
  site_rec: { address: string | null; suburb: string | null; access_notes: string } | null;
  asset_id: string | null;
  asset_rec: { name: string; make_model: string | null; serial: string | null; health: "ok" | "watch" | "fault" } | null;
  ticket_assignees: { user_id: string; is_lead: boolean }[] | null;
  private: boolean;
  ticket_viewers: { user_id: string }[] | null;
};

/** A Postgres interval as PostgREST prints it ("2 days 01:02:03.4", "00:41:10"), in minutes. */
export function intervalMinutes(v: string | null | undefined) {
  if (!v) return 0;
  const days = Number(/(-?\d+) days?/.exec(v)?.[1] ?? 0);
  const t = /(-?)(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(v);
  const clock = t ? (Number(t[2]) * 60 + Number(t[3]) + Number(t[4]) / 60) * (t[1] ? -1 : 1) : 0;
  return days * 1440 + clock;
}

/** `hiddenPrivate`: for admins, how many private tickets they aren't on (they never see which). */
export type LiveData = { tickets: Ticket[]; people: Record<string, Person>; now: string; nowMs: number; hiddenPrivate?: { open: number; total: number } };

export async function loadLiveData(orgId: string, me: string, isAdmin = false): Promise<LiveData> {
  const supabase = await createClient();
  const [t, m, hidden] = await Promise.all([
    supabase
      .from("tickets")
      .select("id, number, title, details, desk, priority, category, status, client, site, assignee, created_by, created_at, sla_due_at, sla_paused_at, closed_at, sla_met, waiting_on, waiting_ref, waiting_since, sla_paused_total, resolution, closed_by, reopened_at, reopen_count, client_id, site_id, contact_id, contact:client_contacts(name, role, phone, email), site_rec:client_sites(address, suburb, access_notes), asset_id, asset_rec:site_assets(name, make_model, serial, health), ticket_assignees(user_id, is_lead), private, ticket_viewers(user_id)")
      .eq("org_id", orgId)
      .order("sla_due_at")
      .limit(1000),
    supabase.from("memberships").select("user_id, title").eq("org_id", orgId),
    isAdmin ? supabase.rpc("hidden_private_tickets", { _org: orgId }) : Promise.resolve({ data: null }),
  ]);
  const h = (Array.isArray(hidden.data) ? hidden.data[0] : null) as { hidden_open?: number; hidden_total?: number } | null;
  const ids = (m.data ?? []).map((x) => x.user_id as string);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name, avatar_path").in("id", ids) : { data: [] };

  const people: Record<string, Person> = {};
  for (const x of m.data ?? []) {
    const profile = profiles?.find((p) => p.id === x.user_id);
    const name = profile ? profile.full_name?.trim() || "Unnamed" : "Former member";
    people[x.user_id as string] = { id: x.user_id as string, name, initials: initials(name), role: (x.title as string | null) ?? "", tint: "forest", photo: avatarUrl(x.user_id as string, profile?.avatar_path as string | null) };
  }

  const nowMs = Date.now();
  const tickets: Ticket[] = ((t.data ?? []) as unknown as Row[]).map((r) => {
    const created = new Date(r.created_at).getTime();
    const due = new Date(r.sla_due_at).getTime();
    const paused = r.sla_paused_at ? new Date(r.sla_paused_at).getTime() : undefined;
    const closed = r.closed_at ? new Date(r.closed_at).getTime() : undefined;
    const team = (r.ticket_assignees ?? []).slice().sort((a, b) => Number(b.is_lead) - Number(a.is_lead)).map((a) => a.user_id);
    const lead = team[0] ?? r.assignee ?? "";
    const status = STATUS[r.status] ?? "new";
    const pausedTotal = intervalMinutes(r.sla_paused_total);
    const waitingSince = r.waiting_since ? new Date(r.waiting_since).getTime() : undefined;
    return {
      id: r.id,
      code: `SNG-${r.number}`,
      number: r.number,
      desk: r.desk,
      priority: PRIORITY[r.priority] ?? 3,
      level: r.priority,
      category: r.category ?? undefined,
      title: r.title,
      client: r.client ?? undefined,
      site: r.site ?? undefined,
      status,
      assignee: lead,
      team,
      slaMinutesLeft: closed ? undefined : Math.round(((paused ?? nowMs) - due) / -60000),
      slaTotal: Math.max(1, Math.round((due - created) / 60000 - pausedTotal)),
      dueAtMs: due,
      pausedAtMs: paused,
      openedAgo: ago(created, nowMs),
      needsYou: team.includes(me),
      openedAt: localTime(created),
      closedAt: closed ? localTime(closed) : undefined,
      loggedBy: r.created_by ?? "",
      description: r.details || "No details yet.",
      slaResult: closed && r.sla_met !== null ? { met: r.sla_met, marginMin: Math.abs(Math.round((due - closed) / 60000)) } : undefined,
      thirdParty: status === "third_party" && (waitingSince ?? paused) ? { name: r.waiting_on ?? "a third party", ref: r.waiting_ref ?? "—", since: localTime(waitingSince ?? paused!) } : undefined,
      waiting: (status === "third_party" || status === "waiting") && waitingSince ? { kind: status === "waiting" ? "client" : "third_party", on: r.waiting_on ?? undefined, ref: r.waiting_ref ?? undefined, sinceMs: waitingSince } : undefined,
      pausedTotalMin: Math.round(pausedTotal),
      resolution: r.resolution ?? undefined,
      closedBy: r.closed_by ?? undefined,
      closedAtMs: closed,
      createdAtMs: created,
      reopenCount: r.reopen_count ?? 0,
      reopenedAtMs: r.reopened_at ? new Date(r.reopened_at).getTime() : undefined,
      clientId: r.client_id ?? undefined,
      siteId: r.site_id ?? undefined,
      contactId: r.contact_id ?? undefined,
      contactInfo: r.contact ? { name: r.contact.name, role: r.contact.role ?? undefined, phone: r.contact.phone ?? undefined, email: r.contact.email ?? undefined } : undefined,
      contact: r.contact ? r.contact.name : undefined,
      assetId: r.asset_id ?? undefined,
      assetInfo: r.asset_rec ? { name: r.asset_rec.name, makeModel: r.asset_rec.make_model ?? undefined, serial: r.asset_rec.serial ?? undefined, health: r.asset_rec.health } : undefined,
      asset: r.asset_rec?.name,
      private: r.private || undefined,
      viewers: r.private ? (r.ticket_viewers ?? []).map((v) => v.user_id) : undefined,
      siteInfo: r.site_rec ? { address: [r.site_rec.address, r.site_rec.suburb].filter(Boolean).join(", ") || undefined, access: r.site_rec.access_notes || undefined } : undefined,
    };
  });
  return { tickets, people, now: localTime(nowMs), nowMs, hiddenPrivate: h ? { open: Number(h.hidden_open ?? 0), total: Number(h.hidden_total ?? 0) } : undefined };
}
