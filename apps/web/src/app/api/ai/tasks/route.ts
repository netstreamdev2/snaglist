import { allow } from "@/lib/server/bearer";
import { personFromPhone, personFromSession } from "@/lib/server/ai/context";
import { planDay, readPlanItems } from "@/lib/server/ai/task-planner";

/*
 * POST /api/ai/tasks: Snag AI's "Plan my day". Body: { items: PlanItem[], orgId? }
 * (lib/smart-tasks.ts planItems). The console sends its session cookie; the
 * phone its own sign-in (Bearer) and the workspace id, checked through RLS.
 * It only orders the person's own tasks and says why; nothing is saved.
 * Support sessions are refused (tasks are personal). 10 plans a minute.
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
  if (!allow(`ai-tasks:${person.userId}`, 10)) return Response.json({ ok: false, error: "That's a lot of plans at once. Give it a minute." }, { status: 429 });

  const items = readPlanItems(body);
  if ("error" in items) return Response.json({ ok: false, error: items.error }, { status: 400 });
  const out = await planDay(person, items);
  return Response.json(out, { status: out.ok ? 200 : 502 });
}
