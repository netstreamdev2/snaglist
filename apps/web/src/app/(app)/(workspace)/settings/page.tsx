import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SettingsView, type SettingsData } from "@/components/settings/settings-view";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { modulesFrom } from "@/lib/modules";

export const metadata: Metadata = { title: "Settings" };

/** Settings, read as the signed-in person: RLS decides what comes back, the role decides what can be changed. */
async function Settings() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const supabase = await createClient();
  const org = viewer.workspace.id;
  const [{ data: auth }, profile, notify, prefs, sla, cats, chans, ws, members] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("profiles").select("full_name").eq("id", viewer.id).maybeSingle(),
    supabase.from("notification_settings").select("settings").eq("user_id", viewer.id).maybeSingle(),
    supabase.from("user_preferences").select("prefs").eq("user_id", viewer.id).maybeSingle(),
    supabase.from("sla_policies").select("priority, minutes").eq("org_id", org),
    supabase.from("ticket_categories").select("name").eq("org_id", org).order("name"),
    supabase.from("chat_channels").select("id, name, topic").eq("org_id", org).eq("kind", "channel").order("created_at"),
    supabase.from("workspace_settings").select("settings").eq("org_id", org).maybeSingle(),
    supabase.from("memberships").select("user_id", { count: "exact", head: true }).eq("org_id", org),
  ]);

  const data: SettingsData = {
    me: {
      id: viewer.id,
      name: (profile.data?.full_name as string | null) ?? viewer.name,
      email: auth.user?.email ?? "",
      title: viewer.title,
      role: viewer.role,
      lastSignIn: auth.user?.last_sign_in_at ?? null,
    },
    notify: (notify.data?.settings as Record<string, boolean>) ?? {},
    prefs: (prefs.data?.prefs as Record<string, string | boolean>) ?? {},
    workspace: {
      id: org,
      name: viewer.workspace.name,
      slug: viewer.workspace.slug,
      plan: viewer.workspace.plan,
      members: members.count ?? 0,
      sla: Object.fromEntries((sla.data ?? []).map((r) => [r.priority as string, r.minutes as number])),
      categories: (cats.data ?? []).map((c) => c.name as string),
      channels: (chans.data ?? []).map((c) => ({ id: c.id as string, name: c.name as string, topic: (c.topic as string | null) ?? null })),
      mileageRate: ((ws.data?.settings as { mileageRate?: number | null })?.mileageRate ?? null) as number | null,
      modules: modulesFrom(ws.data?.settings),
    },
    isAdmin: viewer.role === "admin" && !viewer.support,
    support: Boolean(viewer.support),
  };
  return <SettingsView data={data} />;
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Settings />
    </Suspense>
  );
}
