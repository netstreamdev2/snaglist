import { allow } from "@/lib/server/bearer";
import { personFromPhone, personFromSession } from "@/lib/server/ai/context";
import { assistTicket, draftTicket, readWriterInput } from "@/lib/server/ai/ticket-writer";

/*
 * POST /api/ai/ticket: Snag AI helps write a ticket up while it's logged.
 * Body: { mode: "assist" | "draft", desk, notes, symptoms, impact, urgency,
 * since, category, priority, slaMinutes, clientId, siteId, contactId,
 * assetId, newClient, similar, answers, style, current, orgId? }.
 * The console sends its session cookie; the phone its own sign-in (Bearer)
 * and the workspace id. Records are read as the person (RLS). Nothing is
 * saved: the person checks the write-up and logs the ticket themselves.
 * Quick reads 40 a minute, write-ups 15 a minute, per person.
 */

export async function POST(request: Request) {
  if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) return Response.json({ ok: false, error: "Snag AI isn't set up yet." }, { status: 503 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "That request wasn't readable." }, { status: 400 });
  }
  const person = request.headers.get("authorization") ? await personFromPhone(request, body.orgId) : await personFromSession();
  if ("error" in person) return Response.json({ ok: false, error: person.error }, { status: person.status });

  const draft = body.mode === "draft";
  if (!allow(`ai-ticket-${draft ? "draft" : "assist"}:${person.userId}`, draft ? 15 : 40)) return Response.json({ ok: false, error: "That's a lot at once. Give it a minute." }, { status: 429 });

  const input = readWriterInput(body);
  if ("error" in input) return Response.json({ ok: false, error: input.error }, { status: 400 });
  const out = draft ? await draftTicket(person, input) : await assistTicket(person, input);
  return Response.json(out, { status: out.ok ? 200 : 502 });
}
