import { allow, personFromBearer } from "@/lib/server/bearer";
import { exportName, isMonth, isUuid, loadMileage, mileagePdf, mileageXlsx } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/trips/export?org=<uuid>&month=YYYY-MM&format=xlsx|pdf[&person=<uuid>]
 *
 * The month's finished trips as Excel or PDF. The phone sends its access
 * token as a Bearer header; the web sends its session cookie. Either way
 * the reads run as that person, so row-level security decides whose trips
 * are in the file (their own, or everyone's for a workspace admin).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const org = url.searchParams.get("org");
  const month = url.searchParams.get("month");
  const format = url.searchParams.get("format");
  const person = url.searchParams.get("person");
  if (!isUuid(org) || !isMonth(month) || (format !== "xlsx" && format !== "pdf") || (person !== null && !isUuid(person))) {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }

  let who = await personFromBearer(request);
  if (!who) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) who = { userId: data.user.id, supabase };
  }
  if (!who) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!allow(`export:${who.userId}`, 20)) return Response.json({ error: "Too many exports. Try again in a minute." }, { status: 429 });

  const m = await loadMileage(who.supabase, org, month, person).catch(() => null);
  if (!m) return Response.json({ error: "Not found." }, { status: 404 });

  const personName = person ? m.people[0]?.name : undefined;
  const body = format === "xlsx" ? await mileageXlsx(m) : await mileagePdf(m);
  const name = exportName(m, format, personName);
  return new Response(new Blob([body as BlobPart]), {
    headers: {
      "Content-Type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
