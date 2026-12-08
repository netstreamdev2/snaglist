import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { closeLock } from "./app-lock";
import { rememberKits } from "./kits";
import { dropPush } from "./push";
import { supabase } from "./supabase";

/**
 * Who is signed in, the same lookup as the web's getViewer(): profile,
 * workspace membership (role and job title) and platform role, each read
 * through row-level security as this person.
 */
export type Role = "admin" | "operations" | "user";

/** How a role reads (2026-12-08: Admin, Operations, User). */
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", operations: "Operations", user: "User" };
export type Viewer = {
  id: string;
  email: string;
  name: string;
  firstName: string;
  /** No name saved yet (the one shown is guessed from the email): first sign-in asks for it. */
  needsName: boolean;
  role: Role;
  title: string | null;
  isPlatformAdmin: boolean;
  /** Still on the password an admin gave them: they choose their own first (app/new-password.tsx). */
  mustChangePassword: boolean;
  workspace: { id: string; name: string; slug: string; plan: string } | null;
};

type Auth = {
  /** undefined while the stored session is being read */
  session: Session | null | undefined;
  viewer: Viewer | null;
  refreshViewer: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

function nameFromEmail(email: string) {
  return (email.split("@")[0] ?? "")
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

async function loadViewer(session: Session): Promise<Viewer> {
  const id = session.user.id;
  const email = session.user.email ?? "";
  const [{ data: profile }, { data: membership }, { data: platform }, { data: firstPassword }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", id).maybeSingle<{ full_name: string }>(),
    supabase
      .from("memberships")
      .select("role, title, organizations(id, name, slug, plan)")
      .eq("user_id", id)
      .order("created_at")
      .limit(1)
      .maybeSingle<{ role: Role; title: string | null; organizations: Viewer["workspace"] }>(),
    supabase.from("platform_admins").select("user_id").eq("user_id", id).maybeSingle(),
    supabase.from("first_passwords").select("user_id").eq("user_id", id).maybeSingle(),
  ]);
  const name = profile?.full_name?.trim() || nameFromEmail(email) || "there";
  // Everyone's own kit colour, known before any screen draws a person (2026-12-08).
  if (membership?.organizations?.id) {
    const { data: kits } = await supabase.from("memberships").select("user_id, kit").eq("org_id", membership.organizations.id);
    rememberKits(Object.fromEntries((kits ?? []).map((k) => [k.user_id as string, k.kit as number | null])));
  }
  return {
    id,
    email,
    name,
    firstName: name.split(" ")[0] ?? name,
    needsName: !profile?.full_name?.trim(),
    role: membership?.role === "admin" || membership?.role === "operations" ? membership.role : "user",
    title: membership?.title ?? null,
    isPlatformAdmin: Boolean(platform),
    mustChangePassword: Boolean(firstPassword),
    workspace: membership?.organizations ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<Viewer | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "SIGNED_OUT") closeLock();
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!session) return;
    let live = true;
    loadViewer(session).then((v) => live && setLoaded(v));
    return () => {
      live = false;
    };
    // Reload when the person changes, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  // Only ever the viewer for the session that's signed in now.
  const viewer = loaded && loaded.id === userId ? loaded : null;

  const refreshViewer = useCallback(async () => {
    if (session) setLoaded(await loadViewer(session));
  }, [session]);

  const signOut = useCallback(async () => {
    await dropPush();
    await supabase.auth.signOut();
  }, []);

  return <AuthContext.Provider value={{ session, viewer, refreshViewer, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
