/*
 * What an alert says, from a row of a ticket's history (ticket_events), and
 * whether it concerns you. Exact copy on the console and the phone
 * (apps/web/src/lib and apps/mobile/src/lib): keep them identical.
 */
export type AlertEvent = { id: string | number; ticket_id: string; kind: string; actor: string | null; detail: Record<string, unknown> | null; at: string };
export type AlertWords = { who: string; text: string };

const DESK: Record<string, string> = { support: "a customer call", field: "a site visit", dev: "a bug" };
const STATUS: Record<string, string> = { new: "New", in_progress: "In progress", en_route: "On the way", on_site: "On site", waiting_client: "Waiting on client", third_party: "Waiting on third party", done: "Closed" };
const PRIORITY: Record<string, string> = { immediate: "Immediate", urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const say = (v: unknown, max = 80) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length > max ? `${s.slice(0, max).trimEnd()}…` : s;
};

/** Admins hear about the whole workspace; everyone else about tickets they're on or logged. Never your own doing. */
export function concernsMe(e: AlertEvent, me: string, isAdmin: boolean, myTickets: Set<string>) {
  if (e.actor === me) return false;
  return isAdmin || myTickets.has(e.ticket_id) || list(e.detail?.added).includes(me);
}

/** "Thandi" + "put you on it". `nameOf` gives a person's first name. */
export function alertWords(e: AlertEvent, me: string, nameOf: (id: string) => string): AlertWords {
  const d = e.detail ?? {};
  const who = e.actor ? nameOf(e.actor) : "Snaglist";
  const names = (ids: string[]) => ids.map((id) => (id === me ? "you" : nameOf(id))).join(", ");
  switch (e.kind) {
    case "created":
      return { who, text: `logged ${DESK[String(d.desk)] ?? "a ticket"}` };
    case "assigned": {
      const added = list(d.added);
      const removed = list(d.removed);
      if (added.includes(me)) return { who, text: added.length > 1 ? `put you and ${names(added.filter((x) => x !== me))} on it` : "put you on it" };
      if (added.length) return { who, text: `put ${names(added)} on it` };
      if (removed.length) return { who, text: `took ${names(removed)} off it` };
      return { who, text: typeof d.lead === "string" ? `made ${names([d.lead])} the lead` : "changed the team" };
    }
    case "update":
      return { who, text: `posted: “${say(d.body)}”` };
    case "status":
      if (d.reopened) return { who, text: `reopened it${say(d.note) ? `: “${say(d.note, 60)}”` : ""}` };
      if (d.to === "done") return { who, text: `closed it${d.sla_met === false ? " · SLA missed" : d.sla_met === true ? " · SLA met" : ""}` };
      return { who, text: `moved it to ${STATUS[String(d.to)] ?? "a new status"}${say(d.waiting_on) ? ` (${say(d.waiting_on, 40)})` : ""}` };
    case "waiting":
      return { who, text: `updated the wait${say(d.waiting_on) ? `: ${say(d.waiting_on, 40)}` : ""}` };
    case "resolution":
      return { who, text: "edited the resolution" };
    case "priority":
      return { who, text: `made it ${PRIORITY[String(d.to)] ?? "a new priority"}` };
    case "attachment":
      return { who, text: d.what === "voice" ? "added a voice note" : "added a photo" };
    case "signoff":
      return { who, text: d.signed ? `got ${say(d.name, 40) || "the client"}’s signature` : "closed it without a signature" };
    case "customer_link":
      return { who, text: d.action === "revoked" ? "stopped the customer link" : "shared it with the customer" };
    case "customer_message":
      return d.from_customer ? { who: say(d.name, 40) || "The customer", text: `wrote: “${say(d.body)}”` } : { who, text: `wrote to the customer: “${say(d.body)}”` };
    case "privacy": {
      const added = list(d.added);
      if (!d.private) return { who, text: "opened it to everyone" };
      if (added.includes(me)) return { who, text: "shared a private ticket with you" };
      return { who, text: d.was_private ? "changed who can see it" : "made it private" };
    }
    case "sla_risk":
      return { who: "SLA", text: "is about to breach" };
    case "sla_breached":
      return { who: "SLA", text: "has been breached" };
    default:
      return { who, text: "changed it" };
  }
}
