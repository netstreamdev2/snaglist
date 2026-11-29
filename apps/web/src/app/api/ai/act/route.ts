import type { AiActResult } from "@/lib/ai-types";
import { allow } from "@/lib/server/bearer";
import { personFromPhone, personFromSession } from "@/lib/server/ai/context";
import { logTicketWith, UUID } from "@/lib/server/tickets-core";

/*
 * POST /api/ai/act: do what a Snag AI card proposed, once the person taps
 * to confirm. The card's payload comes back from the browser or phone, so
 * it's treated like any form the person submits: checked again here, and
 * written as them, through the same code and database rules as the forms
 * (RLS, the ticket guard, set_ticket_assignees, move_ticket...).
 */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const say = (m: string | undefined, fallback: string) => (m && /^(Only|Say|Write|Keep|That|Ticket)/.test(m) ? m : fallback);

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "That request wasn't readable." } satisfies AiActResult, { status: 400 });
  }
  const p = request.headers.get("authorization") ? await personFromPhone(request, body.orgId) : await personFromSession();
  if ("error" in p) return Response.json({ ok: false, error: p.error } satisfies AiActResult, { status: p.status });
  if (!allow(`ai-act:${p.userId}`, 20)) return Response.json({ ok: false, error: "Slow down a little." } satisfies AiActResult, { status: 429 });
  const payload = (body.payload && typeof body.payload === "object" ? body.payload : {}) as Record<string, unknown>;

  let out: AiActResult;
  switch (body.kind) {
    case "log_ticket": {
      const r = await logTicketWith(p.supabase, p.orgId, payload as Parameters<typeof logTicketWith>[2]);
      out = r.ok ? { ok: true, message: `Logged SNG-${r.number}.${r.warning ? ` ${r.warning}` : ""}`, ticketId: r.id, code: `SNG-${r.number}` } : { ok: false, error: r.error };
      break;
    }
    case "move_ticket": {
      const id = typeof payload.ticketId === "string" && UUID.test(payload.ticketId) ? payload.ticketId : null;
      if (!id) {
        out = { ok: false, error: "That ticket isn't valid." };
        break;
      }
      const { error } = await p.supabase.rpc("move_ticket", {
        _ticket: id,
        _status: str(payload.status, 20),
        _note: str(payload.note, 1000) || null,
        _waiting_on: str(payload.waitingOn, 120) || null,
        _waiting_ref: str(payload.waitingRef, 80) || null,
        _resolution: str(payload.resolution, 2000) || null,
      });
      const { data: t } = await p.supabase.from("tickets").select("number").eq("id", id).maybeSingle();
      out = error ? { ok: false, error: say(error.message, "That didn't save. Try again.") } : { ok: true, message: `Done: SNG-${t?.number ?? ""} moved.`, ticketId: id, code: t ? `SNG-${t.number}` : undefined };
      break;
    }
    case "ticket_update": {
      const id = typeof payload.ticketId === "string" && UUID.test(payload.ticketId) ? payload.ticketId : null;
      const text = str(payload.body, 2000);
      if (!id || !text) {
        out = { ok: false, error: "That update isn't valid." };
        break;
      }
      const { error } = await p.supabase.rpc("add_ticket_update", { _ticket: id, _body: text });
      const { data: t } = await p.supabase.from("tickets").select("number").eq("id", id).maybeSingle();
      out = error ? { ok: false, error: say(error.message, "That update didn't post.") } : { ok: true, message: `Posted on SNG-${t?.number ?? ""}.`, ticketId: id, code: t ? `SNG-${t.number}` : undefined };
      break;
    }
    case "client_note": {
      const clientId = typeof payload.clientId === "string" && UUID.test(payload.clientId) ? payload.clientId : null;
      const kind = ["call", "meeting", "email", "visit", "note"].find((k) => k === payload.kind);
      const summary = str(payload.summary, 200).replace(/\s+/g, " ");
      const days = Math.max(0, Math.min(90, Math.round(Number(payload.followUpDays ?? 0)) || 0));
      if (!clientId || !kind || summary.length < 2) {
        out = { ok: false, error: "That log entry isn't valid." };
        break;
      }
      // A follow-up lands at 09:00 South African time, that many days on.
      const follow = days ? new Date(new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10) + "T09:00:00+02:00").toISOString() : null;
      const { error } = await p.supabase.from("client_activities").insert({ org_id: p.orgId, client_id: clientId, kind, summary, follow_up_at: follow });
      out = error ? { ok: false, error: "That didn't save. Try again." } : { ok: true, message: days ? `Logged, with a follow-up in ${days} day${days === 1 ? "" : "s"}.` : "Logged.", clientId };
      break;
    }
    default:
      out = { ok: false, error: "Snag AI can't do that." };
  }
  return Response.json(out, { status: out.ok ? 200 : 400 });
}
