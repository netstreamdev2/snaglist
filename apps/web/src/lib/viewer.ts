import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

/** The signed-in person, their workspace, role and job title. Serializable, so it can go to Client Components. */
export type Viewer = {
  id: string;
  email: string;
  name: string;
  initials: string;
  role: Role;
  title: string | null;
  workspace: { name: string; slug: string; plan: string } | null;
};

type MembershipRow = {
  role: Role;
  title: string | null;
  organizations: { name: string; slug: string; plan: string } | null;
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
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");

  const id = claims.sub;
  const email = typeof claims.email === "string" ? claims.email : "";

  const [{ data: profile }, { data: membership }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", id).maybeSingle<{ full_name: string }>(),
    supabase
      .from("memberships")
      .select("role, title, organizations(name, slug, plan)")
      .eq("user_id", id)
      .order("created_at")
      .limit(1)
      .maybeSingle<MembershipRow>(),
  ]);

  const name = profile?.full_name?.trim() || nameFromEmail(email) || "there";

  return {
    id,
    email,
    name,
    initials: initialsOf(name),
    role: membership?.role ?? "user",
    title: membership?.title ?? null,
    workspace: membership?.organizations ?? null,
  };
});
