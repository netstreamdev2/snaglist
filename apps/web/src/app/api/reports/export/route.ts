import { allow } from "@/lib/server/bearer";
import { isMonth, thisMonth } from "@/lib/server/mileage";
import { loadReport, reportName, reportPdf, reportXlsx } from "@/lib/server/reports";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

/**
 * GET /api/reports/export?month=YYYY-MM&format=xlsx|pdf
 *
 * The Reports page as a file, for the signed-in person's own workspace:
 * the whole workspace for its admins, their own work for everyone else.
 * Support sessions look, but don't take files away.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const month = url.searchParams.get("month");
  const format = url.searchParams.get("format");
  if (!isMonth(month) || month > thisMonth() || (format !== "xlsx" && format !== "pdf")) return Response.json({ error: "Bad request." }, { status: 400 });

  const viewer = await getViewer();
  if (!viewer.workspace) return Response.json({ error: "Not found." }, { status: 404 });
  if (viewer.support) return Response.json({ error: "Support view is read only." }, { status: 403 });
  if (!allow(`report:${viewer.id}`, 20)) return Response.json({ error: "Too many exports. Try again in a minute." }, { status: 429 });

  const r = await loadReport(await createClient(), viewer.workspace.id, month, { id: viewer.id, admin: viewer.role === "admin" }).catch(() => null);
  if (!r) return Response.json({ error: "Couldn't make the report. Try again." }, { status: 500 });
  const body = format === "xlsx" ? await reportXlsx(r) : await reportPdf(r);
  return new Response(new Blob([body as BlobPart]), {
    headers: {
      "Content-Type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "Content-Disposition": `attachment; filename="${reportName(r, format)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
