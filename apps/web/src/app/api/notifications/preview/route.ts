import { renderEmail, sampleJob, type EmailKind } from "@/lib/server/email";
import { getViewer } from "@/lib/viewer";

/**
 * GET /api/notifications/preview?kind=assigned|created|sla_risk|sla_breached
 * Shows a notification email in the browser with sample data, addressed to
 * you (development only; signed-in people only). Nothing is sent.
 */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const viewer = await getViewer().catch(() => null);
  if (!viewer?.id) return new Response("Sign in first.", { status: 401 });
  const kinds: EmailKind[] = ["assigned", "created", "sla_risk", "sla_breached"];
  const asked = new URL(request.url).searchParams.get("kind") as EmailKind | null;
  const kind = asked && kinds.includes(asked) ? asked : "assigned";
  const mail = renderEmail(sampleJob(kind, { id: viewer.id, name: viewer.name }, viewer.workspace?.name ?? "Your workspace"), new URL(request.url).origin);
  const nav = `<div style="position:fixed;top:0;left:0;right:0;z-index:9;display:flex;gap:6px;padding:8px 12px;background:#0a211c;font:13px Helvetica,Arial,sans-serif">${kinds
    .map((k) => `<a href="?kind=${k}" style="padding:6px 10px;color:${k === kind ? "#0a211c" : "#d6c7a8"};background:${k === kind ? "#d6c7a8" : "transparent"};text-decoration:none">${k.replace("_", " ")}</a>`)
    .join("")}<span style="margin-left:auto;color:#d6c7a8;padding:6px 0">Subject: ${mail.subject.replace(/</g, "&lt;")}</span></div><div style="height:44px"></div>`;
  return new Response(mail.html.replace("<body style=\"margin:0;padding:0;background:#f4eee2\">", `<body style="margin:0;padding:0;background:#f4eee2">${nav}`), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
