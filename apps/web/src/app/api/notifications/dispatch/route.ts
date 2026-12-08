import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { rememberKits } from "@/lib/kits";
import { renderEmail, type EmailJob } from "@/lib/server/email";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";

/*
 * POST (or GET, for schedulers) /api/notifications/dispatch
 * Authorization: Bearer <EMAIL_DISPATCH_KEY or CRON_SECRET>
 *
 * Runs the SLA check, then sends the queued notification emails through
 * Resend. The database hands over the queue only for the dispatch key
 * (its hash is in private.dispatch_keys); this route holds no service key.
 * Call it every minute (Vercel Cron in production; a loop on this machine
 * in development).
 *
 * Env (server only): EMAIL_DISPATCH_KEY, RESEND_API_KEY, EMAIL_FROM
 * ("Snaglist <alerts@your-domain>"), APP_URL, optional CRON_SECRET, and
 * EMAIL_REDIRECT_TO to send every email to one inbox while testing.
 */

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function run(request: Request) {
  const key = process.env.EMAIL_DISPATCH_KEY ?? "";
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const cron = process.env.CRON_SECRET ?? "";
  if (!key || !given || !(same(given, key) || (cron && same(given, cron)))) return Response.json({ error: "Not allowed." }, { status: 401 });

  const db = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const scan = await db.rpc("email_scan", { _key: key });
  const resend = process.env.RESEND_API_KEY;
  if (!resend) return Response.json({ sla: scan.data ?? 0, sent: 0, note: "RESEND_API_KEY isn't set: SLA warnings ran, emails wait in the queue." });

  const { data: jobs, error } = await db.rpc("email_claim", { _key: key, _limit: 25 });
  if (error) return Response.json({ error: "Couldn't read the queue." }, { status: 500 });

  const from = process.env.EMAIL_FROM ?? "Snaglist <onboarding@resend.dev>";
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const redirect = process.env.EMAIL_REDIRECT_TO;
  let sent = 0;
  let failed = 0;
  for (const j of (jobs ?? []) as { id: number; kind: EmailJob["kind"]; to_email: string; to_name: string; to_id: string; org_name: string; actor_id: string | null; actor_name: string | null; ticket: EmailJob["ticket"] }[]) {
    // Everyone in the email wears their own kit colour (email_claim sends the workspace's kits).
    rememberKits(((j.ticket as unknown as { kits?: Record<string, number> }).kits) ?? {});
    const mail = renderEmail({ kind: j.kind, toName: j.to_name, toId: j.to_id, orgName: j.org_name, actorId: j.actor_id, actorName: j.actor_name, ticket: j.ticket }, appUrl);
    const to = redirect || j.to_email;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json", "Idempotency-Key": `snaglist-email-${j.id}` },
      body: JSON.stringify({ from, to: [to], subject: redirect ? `${mail.subject} [for ${j.to_email}]` : mail.subject, html: mail.html, text: mail.text, tags: [{ name: "kind", value: j.kind }] }),
      signal: AbortSignal.timeout(15_000),
    }).catch((e: Error) => ({ ok: false, status: 0, text: async () => e.message }) as Response);
    const ok = res.ok;
    if (ok) sent++;
    else failed++;
    await db.rpc("email_done", { _key: key, _id: j.id, _ok: ok, _error: ok ? null : `${res.status} ${(await res.text()).slice(0, 300)}` });
  }
  return Response.json({ sla: scan.data ?? 0, sent, failed });
}

export const POST = run;
export const GET = run;
