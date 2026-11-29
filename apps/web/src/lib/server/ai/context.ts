import type { SupabaseClient } from "@supabase/supabase-js";
import { personFromBearer } from "@/lib/server/bearer";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

/*
 * Who is asking Snag AI, and what it may know for them. Everything the AI
 * reads goes through `supabase`, which acts as this person: row-level
 * security keeps it inside their workspace, whatever is asked. On top of
 * that, `desks` and `isAdmin` narrow what the tools offer by role:
 * business figures are for admins; Users see their own work and the desks
 * that fit their job title (a title never widens access).
 */

export type Desk = "support" | "field" | "dev";

export type AiPerson = {
  userId: string;
  name: string;
  firstName: string;
  role: "admin" | "user";
  isAdmin: boolean;
  title: string | null;
  orgId: string;
  orgName: string;
  /** Desks whose tickets this person may ask about (admins: all). */
  desks: Desk[];
  /** Drives to sites for work (trips and mileage are theirs to ask about). */
  drives: boolean;
  supabase: SupabaseClient;
  /** Their latest message, word for word (set per question by the agent). */
  said?: string;
};

const FITS: Record<Desk, RegExp> = { support: /support|service desk|help ?desk|call cent|operations/i, field: /technician|field/i, dev: /develop|programmer|software/i };
const DRIVES = /technician|field/i;

function scope(role: "admin" | "user", title: string | null): { desks: Desk[]; drives: boolean } {
  if (role === "admin") return { desks: ["support", "field", "dev"], drives: Boolean(title && DRIVES.test(title)) };
  const desks = (Object.keys(FITS) as Desk[]).filter((d) => title && FITS[d].test(title));
  return { desks, drives: Boolean(title && DRIVES.test(title)) };
}

/** The console: the session cookie (support sessions are read only, so no AI there). */
export async function personFromSession(): Promise<AiPerson | { error: string; status: number }> {
  const viewer = await getViewer().catch(() => null);
  if (!viewer?.id) return { error: "Sign in again.", status: 401 };
  if (!viewer.workspace) return { error: "Open your workspace first.", status: 403 };
  if (viewer.support) return { error: "Snag AI isn't available in a support session.", status: 403 };
  const role = viewer.role === "admin" ? "admin" : "user";
  return {
    userId: viewer.id,
    name: viewer.name,
    firstName: viewer.name.split(" ")[0] ?? viewer.name,
    role,
    isAdmin: role === "admin",
    title: viewer.title,
    orgId: viewer.workspace.id,
    orgName: viewer.workspace.name,
    ...scope(role, viewer.title),
    supabase: await createClient(),
  };
}

/** The phone: its own sign-in (Bearer), and the workspace it names, checked through RLS. */
export async function personFromPhone(request: Request, orgId: unknown): Promise<AiPerson | { error: string; status: number }> {
  const person = await personFromBearer(request);
  if (!person) return { error: "Sign in again.", status: 401 };
  if (typeof orgId !== "string" || !/^[0-9a-f-]{36}$/i.test(orgId)) return { error: "Open your workspace first.", status: 400 };
  const { data: m } = await person.supabase.from("memberships").select("role, title, organizations(name)").eq("org_id", orgId).eq("user_id", person.userId).maybeSingle();
  if (!m) return { error: "You're not in that workspace.", status: 403 };
  const { data: p } = await person.supabase.from("profiles").select("full_name").eq("id", person.userId).maybeSingle();
  const name = (p?.full_name as string | null) ?? "there";
  const role = m.role === "admin" ? "admin" : "user";
  const title = (m.title as string | null) ?? null;
  return {
    userId: person.userId,
    name,
    firstName: name.split(" ")[0] ?? name,
    role,
    isAdmin: role === "admin",
    title,
    orgId,
    orgName: ((m.organizations as { name?: string } | null)?.name ?? "your workspace") as string,
    ...scope(role, title),
    supabase: person.supabase,
  };
}
