import type { AiTurn } from "@/lib/ai-types";
import { allow } from "@/lib/server/bearer";
import { ask } from "@/lib/server/ai/agent";
import { personFromPhone, personFromSession } from "@/lib/server/ai/context";

/*
 * POST /api/ai: ask Snag AI. The console sends its session cookie; the
 * phone sends its own sign-in (Bearer) and the workspace id. Body:
 * { turns: [{ role, text }…], orgId?, context?: { ticket?, page? } }.
 * 20 questions a minute per person.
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
  if (!allow(`ai:${person.userId}`, 20)) return Response.json({ ok: false, error: "That's a lot of questions at once. Give it a minute." }, { status: 429 });

  // The last 12 turns, plain text only, trimmed.
  const turns: AiTurn[] = (Array.isArray(body.turns) ? body.turns : [])
    .filter((t): t is { role: string; text: string } => Boolean(t) && typeof (t as AiTurn).text === "string" && ((t as AiTurn).role === "user" || (t as AiTurn).role === "assistant"))
    .slice(-12)
    .map((t) => ({ role: t.role as AiTurn["role"], text: t.text.slice(0, 2000) }));
  if (!turns.length || turns[turns.length - 1]!.role !== "user" || !turns[turns.length - 1]!.text.trim()) return Response.json({ ok: false, error: "Ask something first." }, { status: 400 });
  const ctx = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
  const context = {
    ticket: typeof ctx.ticket === "string" && /^SNG-\d{1,7}$/.test(ctx.ticket) ? ctx.ticket : undefined,
    page: typeof ctx.page === "string" ? ctx.page.replace(/[^a-z /-]/gi, "").slice(0, 40) : undefined,
  };
  const answer = await ask(person, turns, context);
  return Response.json(answer, { status: answer.ok ? 200 : 502 });
}
