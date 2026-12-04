"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type SignInError = { field: "email" | "password" | "form"; message: string };

/** On success the client plays its sign-in moment, then navigates to `next`. */
export type SignInResult = ({ ok: true; firstName: string; next: string }) | ({ ok: false } & SignInError);

/** Only same-site paths, so `?next=` can't bounce someone to another website. */
function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/dashboard";
}

export async function signIn(email: unknown, password: unknown, next?: unknown): Promise<SignInResult> {
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email.trim()) || email.length > 254) {
    return { ok: false, field: "email", message: "Enter the email address you use for work." };
  }
  if (typeof password !== "string" || !password || password.length > 128) {
    return { ok: false, field: "password", message: "Enter your password." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });

  if (error || !data.user) {
    if (error?.code === "invalid_credentials") return { ok: false, field: "password", message: "That email and password don't match. Check both and try again." };
    if (error?.code === "email_not_confirmed") return { ok: false, field: "email", message: "This account hasn't been confirmed yet. Ask your admin to resend the invite." };
    if (error?.status === 429) return { ok: false, field: "form", message: "Too many attempts. Wait a minute, then try again." };
    return { ok: false, field: "form", message: "We couldn't sign you in just now. Try again in a moment." };
  }

  // Row-level security limits this to the person's own profile.
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", data.user.id).maybeSingle<{ full_name: string }>();
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] ?? "";

  // Platform super admins land on the organisations view unless a page was asked for.
  const { data: platform } = await supabase.from("platform_admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
  // Everyone else lands on their chosen start page (Settings → Preferences) unless a page was asked for.
  let destination = !next && platform ? "/platform" : safeNext(next);
  if (!next && !platform) {
    const { data: prefs } = await supabase.from("user_preferences").select("prefs").eq("user_id", data.user.id).maybeSingle<{ prefs: { startPage?: string } }>();
    const start = prefs?.prefs?.startPage;
    if (start && ["dashboard", "tickets", "chat", "mileage"].includes(start)) destination = `/${start}`;
  }

  // First sign-in: choose your own password before anything else (getViewer enforces it too).
  const { data: due } = await supabase.from("first_passwords").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (due) destination = "/new-password";

  return { ok: true, firstName, next: destination };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
