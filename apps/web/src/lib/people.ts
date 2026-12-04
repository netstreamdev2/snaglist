import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/roles";

/** Someone in the workspace, as People pages show them. */
export type Person = {
  id: string;
  name: string;
  role: Role;
  title: string | null;
  /** Their title is one the admins marked as management. */
  management: boolean;
  joined: string;
  joinedIso: string;
};

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });

/**
 * Everyone in one workspace, read as the signed-in person through
 * row-level security (members see their own team, nobody else's).
 * Only call after the session has been read.
 */
export async function loadPeople(orgId: string): Promise<{ people: Person[]; managementTitles: string[] }> {
  const supabase = await createClient();
  const [members, titles] = await Promise.all([
    supabase.from("memberships").select("user_id, role, title, created_at").eq("org_id", orgId).order("created_at"),
    supabase.from("job_titles").select("name, is_management").eq("org_id", orgId),
  ]);
  const ids = (members.data ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const managementTitles = (titles.data ?? []).filter((t) => t.is_management).map((t) => t.name as string);

  const people = (members.data ?? [])
    .map((m) => ({
      id: m.user_id as string,
      name: profiles?.find((p) => p.id === m.user_id)?.full_name?.trim() || "No name yet",
      role: m.role as Role,
      title: (m.title as string | null) ?? null,
      management: Boolean(m.title && managementTitles.includes(m.title)),
      joined: when.format(new Date(m.created_at)),
      joinedIso: m.created_at as string,
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
  return { people, managementTitles: managementTitles.toSorted() };
}
