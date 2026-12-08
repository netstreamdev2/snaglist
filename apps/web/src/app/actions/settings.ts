"use server";

import { revalidatePath } from "next/cache";
import { checkArea } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { MODULE_INFO } from "@/lib/modules";

/*
 * Settings. Your own name for everyone; the workspace's name, SLA times,
 * categories, chat channels and mileage rate for its admins. Every input is
 * checked here, writes run as the signed-in person (so RLS, the column
 * grants and the database's own checks apply again), and support sessions
 * are refused (checkArea). Preferences and notification switches are saved
 * from the browser through their own checked database functions.
 */

export type SettingsResult = { ok: true; message: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIORITIES = ["immediate", "urgent", "high", "medium", "low"] as const;
const done = (message: string): SettingsResult => (revalidatePath("/settings"), { ok: true, message });
const fail = (error: string): SettingsResult => ({ ok: false, error });

async function admin(orgId: unknown) {
  const r = await checkArea("administration");
  if ("error" in r) return { error: r.error };
  if (typeof orgId !== "string" || !UUID.test(orgId) || r.viewer.workspace?.id !== orgId) return { error: "You don't have access to that workspace." };
  return { orgId, supabase: await createClient() };
}

/* ── You ──────────────────────────────────────────────────── */

export async function updateMyName(name: unknown): Promise<SettingsResult> {
  const viewer = await getViewer();
  if (viewer.support) return fail("Support view is read only.");
  const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (clean.length < 2 || clean.length > 80) return fail("Your name should be 2 to 80 characters.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update({ full_name: clean }).eq("id", viewer.id).select("id");
  if (error || !data?.length) return fail("That didn't save. Try again.");
  revalidatePath("/", "layout");
  return done("Your name is saved.");
}

/* ── The workspace (admins) ───────────────────────────────── */

export async function updateWorkspaceName(orgId: unknown, name: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (clean.length < 2 || clean.length > 80) return fail("The name should be 2 to 80 characters.");
  const { data, error } = await g.supabase.from("organizations").update({ name: clean }).eq("id", g.orgId).select("id");
  if (error || !data?.length) return fail("That didn't save. Try again.");
  revalidatePath("/", "layout");
  return done("Workspace name saved.");
}

export async function updateSlaMinutes(orgId: unknown, priority: unknown, minutes: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  if (!PRIORITIES.includes(priority as (typeof PRIORITIES)[number])) return fail("Unknown priority.");
  const m = typeof minutes === "number" ? Math.round(minutes) : NaN;
  if (!(m >= 15 && m <= 43200)) return fail("SLA times are between 15 minutes and 30 days.");
  const { data, error } = await g.supabase.from("sla_policies").update({ minutes: m }).eq("org_id", g.orgId).eq("priority", priority as string).select("priority");
  if (error || !data?.length) return fail("That didn't save. Try again.");
  return done("SLA time saved. New tickets use it; open tickets keep the time they started with.");
}

export async function addCategory(orgId: unknown, name: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (clean.length < 2 || clean.length > 60) return fail("A category is 2 to 60 characters.");
  const { error } = await g.supabase.from("ticket_categories").insert({ org_id: g.orgId, name: clean });
  if (error) return fail(error.code === "23505" ? "That category already exists." : "That didn't save. Try again.");
  return done(`Added “${clean}”.`);
}

export async function removeCategory(orgId: unknown, name: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  if (typeof name !== "string" || !name) return fail("Unknown category.");
  const { data, error } = await g.supabase.from("ticket_categories").delete().eq("org_id", g.orgId).eq("name", name).select("name");
  if (error) return fail(error.code === "23503" ? "Tickets use that category, so it stays." : "That didn't delete. Try again.");
  if (!data?.length) return fail("That category is already gone.");
  return done(`Removed “${name}”.`);
}

export async function addChannel(orgId: unknown, name: unknown, topic: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  const slug = typeof name === "string" ? name.toLowerCase().trim().replace(/^#/, "").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) : "";
  if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(slug)) return fail("Use 2 to 30 letters, numbers or dashes, e.g. site-visits.");
  const t = typeof topic === "string" ? topic.trim().slice(0, 160) : "";
  const { error } = await g.supabase.from("chat_channels").insert({ org_id: g.orgId, name: slug, topic: t || null });
  if (error) return fail(error.code === "23505" ? `#${slug} already exists.` : "That didn't save. Try again.");
  return done(`#${slug} is open. Everyone in the workspace can see it.`);
}

export async function setChannelTopic(orgId: unknown, channelId: unknown, topic: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  if (typeof channelId !== "string" || !UUID.test(channelId)) return fail("Unknown channel.");
  const { error } = await g.supabase.rpc("set_channel_topic", { _channel: channelId, _topic: typeof topic === "string" ? topic : "" });
  if (error) return fail("That didn't save. Try again.");
  return done("Topic saved.");
}

export async function saveMileageRate(orgId: unknown, rate: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  const n = rate === null || rate === "" ? null : typeof rate === "number" ? rate : Number(String(rate).replace(",", "."));
  if (n !== null && !(Number.isFinite(n) && n >= 0 && n <= 100)) return fail("The rate is between R0 and R100 per km.");
  const { error } = await g.supabase.rpc("save_workspace_settings", { _org: g.orgId, _settings: { mileageRate: n === null ? null : Math.round(n * 100) / 100, currency: "ZAR" } });
  if (error) return fail("That didn't save. Try again.");
  revalidatePath("/mileage");
  return done(n === null ? "Mileage rate cleared: claims show kilometres only." : `Mileage is claimed at R${n.toFixed(2)} per km.`);
}

/** Feature switches (Settings → Features): admins turn whole areas on or off. Off only hides; nothing is deleted. */
export async function saveModules(orgId: unknown, modules: unknown): Promise<SettingsResult> {
  const g = await admin(orgId);
  if ("error" in g) return fail(g.error!);
  const m = modules && typeof modules === "object" ? (modules as Record<string, unknown>) : {};
  const clean = Object.fromEntries(MODULE_INFO.map((x) => x.key).filter((k) => typeof m[k] === "boolean").map((k) => [k, m[k] as boolean]));
  if (!Object.keys(clean).length) return fail("Nothing to change.");
  const { error } = await g.supabase.rpc("save_workspace_settings", { _org: g.orgId, _settings: { modules: clean } });
  if (error) return fail("That didn't save. Try again.");
  revalidatePath("/", "layout");
  const [k, on] = Object.entries(clean)[0]!;
  const label = MODULE_INFO.find((x) => x.key === k)?.label ?? "That";
  return done(on ? `${label} is on for everyone in the workspace.` : `${label} is off: it's hidden for everyone, and nothing was deleted.`);
}
