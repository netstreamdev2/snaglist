import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { asRole, type Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { parseSupportCookie, SUPPORT_COOKIE } from "@/lib/support-session";
import { DEFAULT_MODULES, modulesFrom, type Modules } from "@/lib/modules";

/** The signed-in person, their workspace, role and job title. Serializable, so it can go to Client Components. */
export type Viewer = {
  id: string;
  email: string;
  name: string;
  initials: string;
  /** Role in their workspace. Platform super admins without a workspace count as admin there. */
  role: Role;
  title: string | null;
  /** Their job title is marked as management (Administration → Job titles). A label, never access. */
  management: boolean;
  /** Runs the Snaglist platform: sees every workspace. Granted only in the database. */
  isPlatformAdmin: boolean;
  workspace: { id: string; name: string; slug: string; plan: string } | null;
  /**
   * Set while a platform super admin is inside a workspace through live
   * support access. They then see it as its admins do, read only: Server
   * Actions refuse changes, and the database grants no writes anyway.
   */
  support: { orgId: string; slug: string; includeChat: boolean; expiresIso: string; grantedBy: string; reason: string } | null;
  /** Which areas this workspace uses (Settings → Features); all on without a workspace. */
  modules: Modules;
  /** Each member's own kit colour in this workspace (user id → index into KITS), unique while there are kits to go round. */
  kits: Record<string, number>;
  /** A support session whose access has just closed (the workspace's slug), so the platform page can say so. */
  supportEnded: string | null;
};

type MembershipRow = {
  role: Role;
  title: string | null;
  organizations: { id: string; name: string; slug: string; plan: string } | null;
};

function nameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "";
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}

/**
 * Who is signed in. Cached per request, so the layout and the page share one lookup.
 * Redirects to /login when there's no valid session.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  // Checking a session compares its expiry with the current time, so it must
  // only ever run at request time, never during a prerender.
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");

  const id = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "";

  // Each read goes through row-level security as this person, so the database decides what they may see.
  const [{ data: profile }, { data: membership }, { data: platform }, { data: firstPassword }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", id).maybeSingle<{ full_name: string }>(),
    supabase
      .from("memberships")
      .select("role, title, organizations(id, name, slug, plan)")
      .eq("user_id", id)
      .order("created_at")
      .limit(1)
      .maybeSingle<MembershipRow>(),
    supabase.from("platform_admins").select("user_id").eq("user_id", id).maybeSingle<{ user_id: string }>(),
    supabase.from("first_passwords").select("user_id").eq("user_id", id).maybeSingle<{ user_id: string }>(),
  ]);
  // Still on the password an admin gave them: they choose their own first.
  if (firstPassword) redirect("/new-password");

  const name = profile?.full_name?.trim() || nameFromEmail(email) || "there";

  let workspace = membership?.organizations ?? null;
  let role: Role = asRole(membership?.role);
  let title = membership?.title ?? null;
  let support: Viewer["support"] = null;
  let supportEnded: string | null = null;

  // A platform super admin with no workspace of their own may be inside one through support access.
  // The cookie only names it; the live grant is checked here, through row-level security, every time.
  const session = platform && !workspace ? parseSupportCookie((await cookies()).get(SUPPORT_COOKIE)?.value) : null;
  if (session) {
    const now = new Date().toISOString();
    const [{ data: org }, { data: grant }] = await Promise.all([
      supabase.from("organizations").select("id, name, slug, plan").eq("id", session.orgId).maybeSingle<{ id: string; name: string; slug: string; plan: string }>(),
      supabase
        .from("support_grants")
        .select("include_chat, expires_at, reason, granted_by")
        .eq("org_id", session.orgId)
        .is("revoked_at", null)
        .lte("starts_at", now)
        .gt("expires_at", now)
        .order("expires_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ include_chat: boolean; expires_at: string; reason: string; granted_by: string | null }>(),
    ]);
    if (org && grant) {
      const { data: granter } = grant.granted_by ? await supabase.from("profiles").select("full_name").eq("id", grant.granted_by).maybeSingle<{ full_name: string }>() : { data: null };
      workspace = org;
      role = "admin"; // mirror what the workspace's admins see
      title = "Snaglist support";
      support = { orgId: org.id, slug: org.slug, includeChat: grant.include_chat, expiresIso: grant.expires_at, grantedBy: granter?.full_name || "An admin", reason: grant.reason };
    } else {
      supportEnded = session.slug;
    }
  }

  // Whether their title is a management one (it widens what's shown, never what's allowed), and the workspace's feature switches.
  let management = false;
  let modules: Modules = DEFAULT_MODULES;
  let kits: Record<string, number> = {};
  if (workspace) {
    const [jt, ws, km] = await Promise.all([
      title && !support ? supabase.from("job_titles").select("is_management").eq("org_id", workspace.id).eq("name", title).maybeSingle<{ is_management: boolean }>() : Promise.resolve({ data: null }),
      supabase.from("workspace_settings").select("settings").eq("org_id", workspace.id).maybeSingle<{ settings: unknown }>(),
      supabase.from("memberships").select("user_id, kit").eq("org_id", workspace.id),
    ]);
    kits = Object.fromEntries((km.data ?? []).filter((r) => typeof r.kit === "number").map((r) => [r.user_id as string, r.kit as number]));
    management = Boolean(jt.data?.is_management);
    modules = modulesFrom(ws.data?.settings);
  }

  return {
    id,
    email,
    name,
    initials: initialsOf(name),
    role,
    title,
    management,
    isPlatformAdmin: Boolean(platform),
    workspace,
    support,
    supportEnded,
    modules,
    kits,
  };
});
