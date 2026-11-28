import "server-only";
import { kitFor } from "@/lib/kits";

/*
 * Snaglist's notification emails. Email clients ignore most CSS, so this
 * is tables and inline styles only: sharp corners, the forest/sand palette,
 * people as their kit-coloured initials squares (the same colours as the
 * apps), and a plain-text twin for every message.
 */

export type EmailKind = "assigned" | "created" | "sla_risk" | "sla_breached";
export type EmailTicket = {
  id: string;
  number: number;
  title: string;
  details?: string | null;
  desk: "support" | "field" | "dev";
  priority: string;
  category?: string | null;
  status: string;
  client?: string | null;
  site?: string | null;
  due: string;
  paused?: string | null;
  created: string;
  team: { id: string; name: string; lead: boolean }[];
};
export type EmailJob = { kind: EmailKind; toName: string; toId: string; orgName: string; actorId?: string | null; actorName?: string | null; ticket: EmailTicket };

const C = {
  forest950: "#0a211c",
  forest900: "#0f2e27",
  forest700: "#1a4f43",
  forest50: "#eef4f0",
  sand100: "#f8f3ea",
  sand200: "#f4eee2",
  sand300: "#e8dfcd",
  sand400: "#d6c7a8",
  paper: "#fffdf9",
  ink: "#10241f",
  ink2: "#4a5a54",
  ink3: "#5e6a64",
  risk: "#b45309",
  breach: "#b3261e",
  ok: "#1f7a4d",
};
const DESK = { support: { label: "Support", color: "#0d7a57" }, field: { label: "Field", color: "#b8873a" }, dev: { label: "Dev", color: "#5b6db5" } } as const;
const PRIORITY: Record<string, { label: string; color: string }> = {
  immediate: { label: "Immediate", color: C.breach },
  urgent: { label: "Urgent", color: "#c2410c" },
  high: { label: "High", color: C.risk },
  medium: { label: "Medium", color: C.ok },
  low: { label: "Low", color: "#2f5d8a" },
};
const STATUS: Record<string, string> = { new: "New", in_progress: "In progress", en_route: "En route", on_site: "On site", waiting_client: "Waiting on client", third_party: "Waiting on third party", done: "Closed" };
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = "'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const first = (name?: string | null) => (name ?? "Someone").split(" ")[0];
const dayClock = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function span(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000);
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
}

/** A person's square: their initials on their kit colour, with the kit's second colour down one side. */
function avatar(id: string, name: string, size = 36) {
  const k = kitFor(id);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>
    <td width="${size - 5}" height="${size}" align="center" valign="middle" style="background:${k.bg};color:${k.fg};font:700 ${Math.round(size * 0.36)}px ${SANS};letter-spacing:0.5px">${esc(initials(name))}</td>
    <td width="5" height="${size}" style="background:${k.away};font-size:0;line-height:0">&nbsp;</td>
  </tr></table>`;
}

export function renderEmail(job: EmailJob, appUrl: string): { subject: string; html: string; text: string } {
  const t = job.ticket;
  const code = `SNG-${t.number}`;
  const desk = DESK[t.desk] ?? DESK.support;
  const pr = PRIORITY[t.priority] ?? { label: t.priority, color: C.ink3 };
  const left = new Date(t.due).getTime() - Date.now();
  const link = `${appUrl.replace(/\/$/, "")}/tickets?ticket=${code}`;
  const by = job.actorName ? first(job.actorName) : null;

  const look = {
    assigned: { strip: C.forest700, eyebrow: "You're on a ticket", head: by ? `${esc(by)} put you on <em style="color:${C.forest700}">${code}</em>` : `You're on <em style="color:${C.forest700}">${code}</em>`, subject: `You're on ${code} · ${t.title}`, cta: `Open ${code}` },
    created: { strip: desk.color, eyebrow: `New ${desk.label.toLowerCase()} ticket`, head: `${by ? `${esc(by)} logged` : "New ticket"} <em style="color:${C.forest700}">${code}</em>`, subject: `New ticket ${code} · ${t.title}`, cta: `Open ${code}` },
    sla_risk: { strip: C.risk, eyebrow: "SLA about to breach", head: `<em style="color:${C.risk}">${code}</em> is about to breach`, subject: `${code} is about to breach its SLA (${span(left)} left)`, cta: "Update the ticket" },
    sla_breached: { strip: C.breach, eyebrow: "SLA breached", head: `<em style="color:${C.breach}">${code}</em> has breached its SLA`, subject: `${code} has breached its SLA`, cta: "Update the ticket" },
  }[job.kind];

  // The SLA, as words and a bar of time used.
  const total = Math.max(1, new Date(t.due).getTime() - new Date(t.created).getTime());
  const used = Math.min(1, Math.max(0, (Date.now() - new Date(t.created).getTime()) / total));
  const slaColor = left < 0 ? C.breach : job.kind === "sla_risk" || used > 0.75 ? C.risk : C.ok;
  const slaWords = t.paused ? "Paused (waiting on a third party)" : left >= 0 ? `${span(left)} left` : `${span(left)} over`;
  const usedPct = Math.round(used * 100);

  const ask =
    job.kind === "sla_risk"
      ? `<p style="margin:14px 0 0;font:15px/1.55 ${SANS};color:${C.ink2}">Please update it now: move it on, add a note, or set it to <b>Waiting on third party</b> if you're held up by a supplier, ISP or vendor (that pauses the clock).</p>`
      : job.kind === "sla_breached"
        ? `<p style="margin:14px 0 0;font:15px/1.55 ${SANS};color:${C.ink2}">It's past the agreed time. Update the client and the ticket so everyone knows where it stands.</p>`
        : job.kind === "assigned"
          ? `<p style="margin:14px 0 0;font:15px/1.55 ${SANS};color:${C.ink2}">Hi ${esc(first(job.toName))}, ${by ? `${esc(by)} added you` : "you've been added"} to this ticket${t.team.find((p) => p.id === job.toId)?.lead ? " as the <b>lead</b>: the SLA is yours" : ""}.</p>`
          : `<p style="margin:14px 0 0;font:15px/1.55 ${SANS};color:${C.ink2}">Hi ${esc(first(job.toName))}, a new ticket was logged in ${esc(job.orgName)}.</p>`;

  const team = t.team.length
    ? `<tr><td style="padding:22px 28px 0">
        <p style="margin:0 0 10px;font:600 10px/1 ${MONO};letter-spacing:1.4px;text-transform:uppercase;color:${C.ink3}">Who's on it</p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">${t.team
          .slice(0, 6)
          .map(
            (p) => `<tr><td style="padding:0 0 8px">${avatar(p.id, p.name, 34)}</td><td style="padding:0 0 8px 12px;font:600 14px ${SANS};color:${C.ink}">${esc(p.name)}${p.id === job.toId ? ` <span style="font-weight:400;color:${C.ink3}">(you)</span>` : ""}${p.lead ? ` <span style="display:inline-block;margin-left:6px;padding:2px 6px;background:${C.forest950};color:${C.paper};font:600 9px ${MONO};letter-spacing:1px">LEAD</span>` : ""}</td></tr>`,
          )
          .join("")}</table>
      </td></tr>`
    : "";

  const where = [t.client, t.site].filter(Boolean).map((x) => esc(x!)).join(" · ");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(look.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.sand200}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(`${look.eyebrow}: ${t.title}`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.sand200}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${C.paper};border:1px solid ${C.sand300};border-collapse:collapse">
  <tr><td style="background:${C.forest950};padding:22px 28px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="font:700 22px ${SANS};letter-spacing:-0.4px;color:${C.paper}">snaglist</td>
      <td align="right" style="font:500 12px ${SANS};color:${C.sand400}">${esc(job.orgName)}</td>
    </tr></table>
  </td></tr>
  <tr><td style="height:5px;background:${look.strip};font-size:0;line-height:0">&nbsp;</td></tr>
  <tr><td style="padding:28px 28px 0">
    <p style="margin:0;font:600 10px/1 ${MONO};letter-spacing:1.6px;text-transform:uppercase;color:${look.strip}">${esc(look.eyebrow)}</p>
    <h1 style="margin:12px 0 0;font:400 30px/1.15 ${SERIF};letter-spacing:-0.5px;color:${C.ink}">${look.head}</h1>
    ${ask}
  </td></tr>
  <tr><td style="padding:22px 28px 0">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.sand300};border-collapse:collapse">
      <tr>
        <td width="6" style="background:${desk.color};font-size:0;line-height:0">&nbsp;</td>
        <td style="padding:16px 18px;background:${C.sand100}">
          <p style="margin:0;font:600 12px ${MONO};color:${C.ink}">${code} <span style="color:${pr.color};letter-spacing:1px">&nbsp;${esc(pr.label.toUpperCase())}</span> <span style="color:${C.ink3}">&nbsp;· ${desk.label}${t.category ? ` · ${esc(t.category)}` : ""}</span></p>
          <p style="margin:8px 0 0;font:700 18px/1.3 ${SANS};color:${C.ink}">${esc(t.title)}</p>
          ${where ? `<p style="margin:4px 0 0;font:14px ${SANS};color:${C.ink3}">${where}</p>` : ""}
          ${t.details ? `<p style="margin:10px 0 0;font:14px/1.5 ${SANS};color:${C.ink2}">${esc(t.details.length > 280 ? `${t.details.slice(0, 280)}…` : t.details)}</p>` : ""}
          <p style="margin:10px 0 0;font:600 11px ${MONO};letter-spacing:0.6px;color:${C.ink2}">STATUS · ${esc((STATUS[t.status] ?? t.status).toUpperCase())}</p>
        </td>
      </tr>
    </table>
  </td></tr>
  <tr><td style="padding:22px 28px 0">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>
      <td style="font:600 10px ${MONO};letter-spacing:1.4px;text-transform:uppercase;color:${C.ink3}">SLA · due ${esc(dayClock(t.due))}</td>
      <td align="right" style="font:700 16px ${MONO};color:${slaColor}">${esc(slaWords)}</td>
    </tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;border-collapse:collapse"><tr>
      ${usedPct > 0 ? `<td width="${usedPct}%" height="6" style="background:${slaColor};font-size:0;line-height:0">&nbsp;</td>` : ""}
      ${usedPct < 100 ? `<td height="6" style="background:${C.sand300};font-size:0;line-height:0">&nbsp;</td>` : ""}
    </tr></table>
  </td></tr>
  ${team}
  <tr><td style="padding:26px 28px 30px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${job.kind === "sla_breached" ? C.breach : C.forest700}">
      <a href="${esc(link)}" style="display:inline-block;padding:14px 22px;font:700 15px ${SANS};color:${C.paper};text-decoration:none">${esc(look.cta)} &rarr;</a>
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:18px 28px;background:${C.sand100};border-top:1px solid ${C.sand300}">
    <p style="margin:0;font:12px/1.6 ${SANS};color:${C.ink3}">You get this because of your notification settings in Snaglist. Change them on the phone under <b>Me → Notifications</b>.</p>
    <p style="margin:6px 0 0;font:12px ${SANS};color:${C.ink3}">${esc(job.orgName)} · sent by Snaglist</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    look.eyebrow.toUpperCase(),
    look.head.replace(/<[^>]+>/g, ""),
    "",
    `${code} · ${pr.label} · ${desk.label}${t.category ? ` · ${t.category}` : ""}`,
    t.title,
    [t.client, t.site].filter(Boolean).join(" · "),
    `Status: ${STATUS[t.status] ?? t.status}`,
    `SLA: due ${dayClock(t.due)} (${slaWords})`,
    t.team.length ? `Team: ${t.team.map((p) => `${p.name}${p.lead ? " (lead)" : ""}`).join(", ")}` : "",
    "",
    `${look.cta}: ${link}`,
    "",
    `Change these emails in Snaglist: Me → Notifications.`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return { subject: look.subject, html, text };
}

export const sampleJob = (kind: EmailKind, me: { id: string; name: string }, orgName: string): EmailJob => ({
  kind,
  toId: me.id,
  toName: me.name,
  orgName,
  actorId: "00000000-0000-4000-8000-000000000002",
  actorName: "Lerato Mokoena",
  ticket: {
    id: "sample",
    number: 1042,
    title: "Phones down across reception",
    details: "All six desk phones at reception show 'No service' since 08:10. The PBX looks fine from here; probably the switch in the comms room.",
    desk: "support",
    priority: kind.startsWith("sla") ? "urgent" : "high",
    category: "Incident",
    status: kind === "sla_breached" ? "on_site" : "in_progress",
    client: "Brightside Dental",
    site: "Main St practice",
    created: new Date(Date.now() - (kind === "sla_breached" ? 5 : 3.4) * 3600e3).toISOString(),
    due: new Date(Date.now() + (kind === "sla_breached" ? -40 : kind === "sla_risk" ? 35 : 150) * 60e3).toISOString(),
    team: [
      { id: me.id, name: me.name, lead: true },
      { id: "00000000-0000-4000-8000-000000000003", name: "Thandi Nkosi", lead: false },
    ],
  },
});
