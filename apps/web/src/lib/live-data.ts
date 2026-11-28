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
  ticket_assignees: { user_id: string; is_lead: boolean }[] | null;
};

export type LiveData = { tickets: Ticket[]; people: Record<string, Person>; now: string; nowMs: number };

export async function loadLiveData(orgId: string, me: string): Promise<LiveData> {
  const supabase = await createClient();
  const [t, m] = await Promise.all([
    supabase
      .from("tickets")
      .select("id, number, title, details, desk, priority, category, status, client, site, assignee, created_by, created_at, sla_due_at, sla_paused_at, closed_at, sla_met, ticket_assignees(user_id, is_lead)")
      .eq("org_id", orgId)
      .order("sla_due_at")
      .limit(1000),
    supabase.from("memberships").select("user_id, title").eq("org_id", orgId),
  ]);
  const ids = (m.data ?? []).map((x) => x.user_id as string);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };

  const people: Record<string, Person> = {};
  for (const x of m.data ?? []) {
    const name = profiles?.find((p) => p.id === x.user_id)?.full_name ?? "Former member";
    people[x.user_id as string] = { id: x.user_id as string, name, initials: initials(name), role: (x.title as string | null) ?? "", tint: "forest" };
  }

  const nowMs = Date.now();
  const tickets: Ticket[] = ((t.data ?? []) as Row[]).map((r) => {
    const created = new Date(r.created_at).getTime();
    const due = new Date(r.sla_due_at).getTime();
    const paused = r.sla_paused_at ? new Date(r.sla_paused_at).getTime() : undefined;
    const closed = r.closed_at ? new Date(r.closed_at).getTime() : undefined;
    const team = (r.ticket_assignees ?? []).slice().sort((a, b) => Number(b.is_lead) - Number(a.is_lead)).map((a) => a.user_id);
    const lead = team[0] ?? r.assignee ?? "";
    const status = STATUS[r.status] ?? "new";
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
      slaTotal: Math.max(1, Math.round((due - created) / 60000)),
      dueAtMs: due,
      pausedAtMs: paused,
      openedAgo: ago(created, nowMs),
      needsYou: team.includes(me),
      openedAt: localTime(created),
      closedAt: closed ? localTime(closed) : undefined,
      loggedBy: r.created_by ?? "",
      description: r.details || "No details yet.",
      slaResult: closed && r.sla_met !== null ? { met: r.sla_met, marginMin: Math.abs(Math.round((due - closed) / 60000)) } : undefined,
      thirdParty: status === "third_party" && paused ? { name: "Third party", ref: "—", since: localTime(paused) } : undefined,
    };
  });
  return { tickets, people, now: localTime(nowMs), nowMs };
}
