/*
 * Logging a ticket the smart way (2026-12-05). Pure functions, no I/O, so the
 * phone can take an exact copy when it gets the same flow.
 *
 * Borrowed from how BMC Remedy logs incidents, then made ours:
 * - Priority from impact × urgency (Remedy's matrix): who's affected, and
 *   whether they can work, decide how hot it is, so two people logging the
 *   same fault get the same priority.
 * - A "smart recorder": type it the way you'd say it, and what's spotted in
 *   the words (the client, the site, the equipment, what's wrong, since when)
 *   is filled in for you, always marked so you can change it.
 * - "What's wrong" picks per desk, grouped like Remedy's categorisation
 *   tiers (Incident › Connectivity › No internet), for people who'd rather
 *   tap than type.
 * Snag AI (lib/server/ai/ticket-writer.ts) then writes the ticket up in four
 * parts: what's wrong, what's happening, what we're doing, how long.
 */

export type Desk = "support" | "field" | "dev";
export type Level = "immediate" | "urgent" | "high" | "medium" | "low";
export type Impact = "one" | "several" | "site" | "widespread";
export type Urgency = "request" | "workaround" | "degraded" | "blocked";
export type Since = "now" | "today" | "yesterday" | "days" | "on_off";
export type AssetKindLike = "phone" | "line" | "network" | "wifi" | "server" | "security" | "printer" | "av" | "computer" | "other";

/* ── Impact × urgency → priority ─────────────────────────── */

export const IMPACTS: { key: Impact; label: string; hint: string }[] = [
  { key: "one", label: "One person", hint: "Just the caller" },
  { key: "several", label: "A few people", hint: "A team, or a few users" },
  { key: "site", label: "A whole site", hint: "Everyone at that place" },
  { key: "widespread", label: "Several sites", hint: "More than one site, or every user" },
];

/** Least to most urgent: the matrix's columns. */
export const URGENCIES: { key: Urgency; label: string; hint: string }[] = [
  { key: "request", label: "Just a request", hint: "Nothing's broken" },
  { key: "workaround", label: "Has a workaround", hint: "Coping for now" },
  { key: "degraded", label: "Slowed down", hint: "Working, badly" },
  { key: "blocked", label: "Can't work", hint: "Stopped until it's fixed" },
];

/** Rows: who's affected. Columns: can they work. Hotter both ways, never cooler. */
export const MATRIX: Record<Impact, Record<Urgency, Level>> = {
  one: { request: "low", workaround: "low", degraded: "medium", blocked: "urgent" },
  several: { request: "low", workaround: "medium", degraded: "high", blocked: "urgent" },
  site: { request: "medium", workaround: "medium", degraded: "high", blocked: "immediate" },
  widespread: { request: "medium", workaround: "high", degraded: "urgent", blocked: "immediate" },
};

export const priorityFrom = (impact: Impact, urgency: Urgency): Level => MATRIX[impact][urgency];
export const impactLabel = (i: Impact) => IMPACTS.find((x) => x.key === i)!.label;
export const urgencyLabel = (u: Urgency) => URGENCIES.find((x) => x.key === u)!.label;

export const SINCE: { key: Since; label: string }[] = [
  { key: "now", label: "Just now" },
  { key: "today", label: "Since this morning" },
  { key: "yesterday", label: "Since yesterday" },
  { key: "days", label: "A few days" },
  { key: "on_off", label: "On and off" },
];
export const sinceLabel = (s: Since) => SINCE.find((x) => x.key === s)!.label;

/* ── What's wrong: picks per desk ─────────────────────────── */

export type Symptom = {
  key: string;
  label: string;
  /** The middle tier of the path: Incident › Connectivity › No internet. */
  group: string;
  words: RegExp;
  category?: string;
  urgency?: Urgency;
  /** Equipment it usually points at, to spot the faulty item at the site. */
  kinds?: AssetKindLike[];
};

const NO_NET = /\b(no internet|internet (is )?(down|off|out|gone)|no connection|offline|fib(re|er)|lte|isp|wan)\b/;

export const SYMPTOMS: Record<Desk, Symptom[]> = {
  field: [
    { key: "no-internet", label: "No internet", group: "Connectivity", words: NO_NET, category: "Incident", urgency: "blocked", kinds: ["network", "wifi"] },
    { key: "wifi", label: "Wi-Fi not working", group: "Connectivity", words: /\b(wi-?fi|wireless|hotspot|access point|signal)\b/, category: "Incident", kinds: ["wifi", "network"] },
    { key: "router", label: "Router offline", group: "Network kit", words: /\b(router|modem|mikrotik|ubiquiti|unifi|tp-?link|lights? (are |is )?(off|red|blinking|flashing))\b/, category: "Incident", kinds: ["network", "wifi"] },
    { key: "slow-net", label: "Slow internet", group: "Connectivity", words: /\b(slow|lag(gy|ging)?|buffer(ing)?|speed)\b/, category: "Incident", urgency: "degraded", kinds: ["network", "wifi"] },
    { key: "cellphone", label: "Cellphone fault", group: "Devices", words: /\b(cell ?phone|mobile phone|iphone|samsung|huawei|cracked|screen|battery|charg(e|er|ing)|sim card|sim)\b/, category: "Incident", kinds: ["phone"] },
    { key: "line", label: "Phone line dead", group: "Telephony", words: /\b(phone line|landline|pabx|pbx|extension|voip|telephone|switchboard|dial ?tone)\b/, category: "Incident", urgency: "blocked", kinds: ["line", "phone"] },
    { key: "computer", label: "Computer won't start", group: "Devices", words: /\b(pc|computer|laptop|desktop|won'?t (start|boot|turn on|switch on)|blue screen)\b/, category: "Incident", kinds: ["computer"] },
    { key: "printer", label: "Printer problem", group: "Printing", words: /\b(print(er|ing)?|toner|paper jam|jam(med)?|scanner|copier)\b/, category: "Incident", kinds: ["printer"] },
    { key: "cctv", label: "Camera or CCTV offline", group: "Security", words: /\b(cctv|cameras?|nvr|dvr|alarm|access control|gate motor)\b/, category: "Incident", kinds: ["security"] },
    { key: "power", label: "Power or UPS", group: "Power", words: /\b(power|ups|load ?shedding|outage|surge|electricity|inverter|battery backup|trip(ped)?)\b/, category: "Incident", kinds: ["network", "server", "other"] },
    { key: "cabling", label: "Cabling or network point", group: "Network kit", words: /\b(cable|cabling|network point|data point|patch|port|switch|rj45)\b/, category: "Incident", kinds: ["network"] },
    { key: "install", label: "New installation", group: "Projects", words: /\b(install(ation)?|new (router|line|point|camera|printer|access point)|set ?up|mount)\b/, category: "Installation", urgency: "request" },
    { key: "maintenance", label: "Routine maintenance", group: "Projects", words: /\b(maintenance|service (visit|check)|check-?up|routine|inspection)\b/, category: "Preventative Maintenance", urgency: "request" },
    { key: "move", label: "Move equipment", group: "Projects", words: /\b(move|relocat(e|ion)|shift (the|it))\b/, category: "Change Management", urgency: "request" },
  ],
  support: [
    { key: "login", label: "Can't log in", group: "Accounts", words: /\b(log ?in|logon|sign ?in|locked( out)?|2fa|mfa|otp|authenticat\w*)\b/, category: "Incident", urgency: "blocked" },
    { key: "password", label: "Password reset", group: "Accounts", words: /\b(password|forgot|forgotten|reset)\b/, category: "Incident", urgency: "blocked" },
    { key: "email", label: "Email problem", group: "Email", words: /\b(e-?mails?|outlook|gmail|mailbox|inbox|sync(ing)?|calendar|exchange|office ?365|m365)\b/, category: "Incident" },
    { key: "no-internet", label: "No internet", group: "Connectivity", words: NO_NET, category: "Incident", urgency: "blocked", kinds: ["network", "wifi"] },
    { key: "software", label: "Software not working", group: "Software", words: /\b(app|application|software|program|crash(es|ed|ing)?|errors?|freez(e|es|ing)|not responding|sage|pastel|excel|word|teams)\b/, category: "Incident" },
    { key: "slow-pc", label: "Computer slow", group: "Devices", words: /\b(slow|sluggish|hang(s|ing)?|takes? (ages|forever))\b/, category: "Incident", urgency: "degraded", kinds: ["computer"] },
    { key: "printing", label: "Can't print", group: "Printing", words: /\b(can'?t print|printer|printing|print queue|scan to e-?mail)\b/, category: "Incident", kinds: ["printer"] },
    { key: "vpn", label: "VPN or remote access", group: "Connectivity", words: /\b(vpn|remote (access|desktop)|anydesk|teamviewer|rdp)\b/, category: "Incident" },
    { key: "security", label: "Virus or scam", group: "Security", words: /\b(virus|malware|phish(ing)?|scam|hack(ed)?|ransomware|suspicious|spam)\b/, category: "Incident", urgency: "blocked" },
    { key: "backup", label: "Backup or lost files", group: "Data", words: /\b(backup|back-?up|restore|recover(y)?|lost (a |the )?(file|files|data)|deleted)\b/, category: "Incident" },
    { key: "new-user", label: "New user setup", group: "Accounts", words: /\b(new (user|starter|employee|staff member)|onboard(ing)?|create (an? )?(account|user|e-?mail))\b/, category: "Change Management", urgency: "request" },
    { key: "licence", label: "Licence or subscription", group: "Software", words: /\b(licen[cs]e|subscription|renew(al)?|expired|activation)\b/, category: "Change Management" },
    { key: "phone-setup", label: "Phone or tablet setup", group: "Devices", words: /\b(whatsapp|tablet|ipad|e-?mail on (my |her |his |their )?phone|set up (my |her |his )?phone)\b/, category: "Change Management", urgency: "request", kinds: ["phone"] },
    { key: "follow-up", label: "Follow-up call", group: "Follow-up", words: /\b(follow ?-?up|call (them |him |her )?back|check in)\b/, category: "Follow up", urgency: "request" },
  ],
  dev: [
    { key: "bug", label: "Bug or error", group: "Defects", words: /\b(bug|errors?|exception|500|stack ?trace|broken|fails?|failing)\b/, category: "Incident" },
    { key: "crash", label: "App crashes", group: "Defects", words: /\b(crash(es|ed|ing)?|freez(e|es|ing)|force close|white screen|blank screen)\b/, category: "Incident", urgency: "blocked" },
    { key: "data", label: "Wrong or missing data", group: "Data", words: /\b(wrong|incorrect|missing|duplicated?s?|doesn'?t (show|match)|not showing)\b/, category: "Incident", urgency: "degraded" },
    { key: "slow", label: "Slow or timing out", group: "Performance", words: /\b(slow|time ?out|timed out|times out|loading|spinner|lag)\b/, category: "Incident", urgency: "degraded" },
    { key: "login", label: "Sign-in problem", group: "Accounts", words: /\b(log ?in|sign ?in|session|token|auth\w*|password)\b/, category: "Incident", urgency: "blocked" },
    { key: "export", label: "Export or report", group: "Reports", words: /\b(export|pdf|excel|xlsx|csv|reports?|download)\b/, category: "Incident" },
    { key: "integration", label: "Integration or sync", group: "Integrations", words: /\b(api|github|webhook|sync|integration|push notifications?|notifications?)\b/, category: "Incident" },
    { key: "mobile", label: "Phone app", group: "Apps", words: /\b(android|ios|apk|expo|phone app|mobile app|play store)\b/, category: "Incident" },
    { key: "ui", label: "Looks wrong on screen", group: "Interface", words: /\b(layout|button|ui|display|alignment|overlap(s|ping)?|cut off|font)\b/, category: "Incident", urgency: "workaround" },
    { key: "feature", label: "Feature request", group: "Requests", words: /\b(feature|would like|could we|can we (add|have)|wish|improve(ment)?|enhancement)\b/, category: "Change Management", urgency: "request" },
  ],
};

/* ── Reading the notes ───────────────────────────────────── */

const IMPACT_WORDS: [Impact, RegExp][] = [
  ["widespread", /\b(all (our |the |of the )?(sites|branches|offices|clients|customers|stores|schools)|every (site|branch|office|store|client)|company-?wide|nationwide|across (all|the) (sites|branches|offices))\b/],
  ["site", /\b(whole|entire) (office|site|building|floor|company|team|school|hotel|shop|store|branch|clinic|practice|warehouse|place)\b|\b(everyone|everybody|all (the )?(staff|users|computers|pcs|phones|tills)|nobody (can|is able)|no ?one (can|is able)|office-?wide)\b/],
  ["several", /\b(a few (people|users|staff|of (us|them))|some (users|people|staff)|several|(two|three|four) (people|users|pcs|computers|laptops)|a couple of|half (the|of the)|multiple (users|people))\b/],
  ["one", /\b(one (user|person|pc|laptop|phone)|(his|her|my|their) (own )?(laptop|pc|computer|phone|cellphone|e-?mail|account|mailbox)|only (him|her|one)|the (ceo|manager|receptionist|director|owner)'?s?)\b/],
];

const URGENCY_WORDS: [Urgency, RegExp][] = [
  ["request", /\b(no rush|not urgent|when(ever)? you (can|get a chance|have time)|next week is fine)\b/],
  ["workaround", /\b(work-?around|for now (we|they|she|he|i) (are|is|am|'re|'s)? ?using|can still|managing for now|temporarily using|using (a|another|their|the other|a mobile|a) (hotspot|printer|laptop|pc|phone|line))\b/],
  ["blocked", /\b(can'?t|cannot|unable to|won'?t|no (internet|signal|power|connection|dial ?tone|network)|down|dead|not working|isn'?t working|offline|stopped working|nothing works|crash(ed|es)?|locked out|urgent|asap|emergency)\b/],
  ["degraded", /\b(slow|intermittent|on and off|keeps (dropping|disconnecting|freezing)|drops?|sometimes|unstable|laggy|glitch(y|es)?|partially|weak signal)\b/],
  ["request", /\b(request|please (install|set ?up|add|create|move)|would like|need (a|an) new|new (user|laptop|line|router|printer)|quote)\b/],
];

const SINCE_WORDS: [Since, RegExp][] = [
  ["on_off", /\b(on and off|intermittent(ly)?|comes and goes|now and then|every now and then|keeps (dropping|going|cutting))\b/],
  ["now", /\b(just now|a few minutes ago|minutes ago|right now|just (went|stopped|died|happened))\b/],
  ["days", /\b(few days|couple of days|since last week|for (a|two|three) (days|weeks)|all week|for days|for a while)\b/],
  ["yesterday", /\b(yesterday|last night|since (last )?(friday|monday|tuesday|wednesday|thursday|saturday|sunday|the weekend))\b/],
  ["today", /\b(this morning|since (this )?morning|today|since (about )?\d{1,2}(:\d{2})? ?(am|pm|h)?)\b/],
];

/** Light, safe normalising for matching: lower case, Wi-Fi as wifi, curly quotes straight. */
const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\bwi[\s-]?fi\b/g, "wifi");

export type Spotted = {
  symptoms: { key: string; label: string; at: number }[];
  impact: Impact | null;
  urgency: Urgency | null;
  since: Since | null;
};

/** What the words alone say: matched picks (in the order they're mentioned), who's affected, how bad, since when. */
export function spot(desk: Desk, notes: string): Spotted {
  const t = norm(notes);
  if (!t.trim()) return { symptoms: [], impact: null, urgency: null, since: null };
  const symptoms = SYMPTOMS[desk]
    .map((s) => {
      const m = s.words.exec(t);
      return m ? { key: s.key, label: s.label, at: m.index } : null;
    })
    .filter((x): x is { key: string; label: string; at: number } => x !== null)
    .sort((a, b) => a.at - b.at);
  return {
    symptoms,
    impact: IMPACT_WORDS.find(([, re]) => re.test(t))?.[0] ?? null,
    urgency: URGENCY_WORDS.find(([, re]) => re.test(t))?.[0] ?? null,
    since: SINCE_WORDS.find(([, re]) => re.test(t))?.[0] ?? null,
  };
}

/* ── Spotting the client, site and equipment ─────────────── */

export type ClientLike = {
  id: string;
  name: string;
  archived?: boolean;
  contacts: { id: string; name: string }[];
  sites: { id: string; name: string; assets: { id: string; name: string; kind: AssetKindLike }[] }[];
};

const GENERIC = new Set(["the", "and", "hotel", "group", "solutions", "services", "pty", "ltd", "school", "clinic", "company", "holdings", "trading", "office", "offices", "centre", "center", "head", "main", "branch", "store", "shop", "house", "park", "estate", "medical", "practice", "attorneys", "inc", "south", "africa", "african", "logistics", "foods", "motors"]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (t: string, phrase: string) => phrase.length >= 3 && new RegExp(`(^|[^a-z0-9])${esc(norm(phrase))}([^a-z0-9]|$)`).test(t);
/** The words in a name that pick it out: "Marula Hotel" → ["marula"]. */
const telling = (name: string) =>
  norm(name)
    .split(/[^a-z0-9&]+/)
    .filter((w) => w.length >= 4 && !GENERIC.has(w));

export type SpottedWhere = { clientId: string; siteId: string | null; contactId: string | null; assetId: string | null; why: string } | null;

/**
 * The client the notes talk about: by its name, a telling word of it
 * ("marula"), one of its sites, or someone who works there (full name).
 * Only when one client clearly wins. Then its site (named, or its only one),
 * the caller, and the equipment that fits what's wrong.
 */
export function spotWhere(notes: string, clients: ClientLike[], desk: Desk | null): SpottedWhere {
  const t = norm(notes);
  if (t.trim().length < 3) return null;
  const scored = clients
    .filter((c) => !c.archived)
    .map((c) => {
      let score = 0;
      let why = "";
      const word = telling(c.name).find((x) => has(t, x));
      if (has(t, c.name)) {
        score += 4;
        why = `“${c.name}”`;
      } else if (word) {
        score += 3;
        why = `“${word}”`;
      }
      // Someone who works there, by full name, is as good as the client's name.
      const contact = c.contacts.find((k) => k.name.includes(" ") && has(t, k.name));
      if (contact) {
        score += 3;
        why ||= contact.name;
      }
      // A site's name only adds to that (lots of clients have a "Reception").
      const site = c.sites.find((s) => telling(s.name).length > 0 && has(t, s.name));
      if (site) score += 2;
      return { c, score, why, site, contact };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (!top || (scored[1] && scored[1].score === top.score)) return null;
  const c = top.c;
  const site = top.site ?? (c.sites.length === 1 ? c.sites[0]! : null);
  // A first name alone points at the caller only within the client we already found.
  const contact = top.contact ?? c.contacts.find((k) => has(t, k.name.split(" ")[0] ?? "")) ?? null;
  return { clientId: c.id, siteId: site?.id ?? null, contactId: contact?.id ?? null, assetId: site ? spotAsset(notes, site.assets, desk) : null, why: top.why };
}

/** The equipment at the site that the notes point at: named outright, or the only one of the kind the fault is about. */
export function spotAsset(notes: string, assets: { id: string; name: string; kind: AssetKindLike }[], desk: Desk | null): string | null {
  if (!assets.length) return null;
  const t = norm(notes);
  const named = assets.filter((a) => telling(a.name).some((w) => has(t, w)));
  if (named.length === 1) return named[0]!.id;
  if (!desk) return null;
  const kinds = new Set(SYMPTOMS[desk].filter((s) => s.words.test(t)).flatMap((s) => s.kinds ?? []));
  const fit = assets.filter((a) => kinds.has(a.kind));
  return fit.length === 1 ? fit[0]!.id : null;
}

/* ── Marking what was understood, as it's typed ──────────── */

export type MarkKind = "client" | "contact" | "site" | "asset" | "symptom" | "urgency" | "impact" | "since";
export type Mark = { from: number; to: number; kind: MarkKind; label: string };

const KIND_RANK: Record<MarkKind, number> = { client: 0, contact: 1, site: 2, asset: 3, symptom: 4, urgency: 5, impact: 6, since: 7 };

/** Every place a pattern matches (the patterns above are written for lower case). */
function allMatches(t: string, re: RegExp): [number, number][] {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  const out: [number, number][] = [];
  for (let m = g.exec(t); m; m = g.exec(t)) {
    if (!m[0]) {
      g.lastIndex++;
      continue;
    }
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

/** Every place a phrase stands as whole words. */
function phrase(t: string, p: string): [number, number][] {
  const q = p.toLowerCase().replace(/[’‘]/g, "'").trim();
  const out: [number, number][] = [];
  if (q.length < 3) return out;
  for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + 1)) {
    if (!/[a-z0-9]/.test(t[i - 1] ?? "") && !/[a-z0-9]/.test(t[i + q.length] ?? "")) out.push([i, i + q.length]);
  }
  return out;
}

/**
 * Where in the notes each thing that was understood is written: the client,
 * the caller, the site, the equipment (by the names given), what's wrong,
 * how bad, who's affected and since when. For drawing them as marks under
 * the text while it's typed. Overlaps keep the most telling one.
 */
export function marks(desk: Desk | null, notes: string, named: { client?: string | null; contact?: string | null; site?: string | null; asset?: string | null } = {}): Mark[] {
  const t = notes.toLowerCase().replace(/[’‘]/g, "'");
  // Lower-casing can change the length of rare letters; then positions wouldn't line up.
  if (t.length !== notes.length || !t.trim()) return [];
  const found: Mark[] = [];
  const add = (kind: MarkKind, label: string, at: [number, number][]) => at.forEach(([from, to]) => found.push({ from, to, kind, label }));
  if (named.client) {
    const whole = phrase(t, named.client);
    add("client", named.client, whole.length ? whole : telling(named.client).flatMap((w) => phrase(t, w)));
  }
  if (named.contact) {
    const whole = phrase(t, named.contact);
    add("contact", named.contact, whole.length ? whole : phrase(t, named.contact.split(" ")[0] ?? ""));
  }
  if (named.site && telling(named.site).length) add("site", named.site, phrase(t, named.site));
  if (named.asset) add("asset", named.asset, telling(named.asset).flatMap((w) => phrase(t, w)));
  if (desk) for (const s of SYMPTOMS[desk]) add("symptom", s.label, allMatches(t, s.words));
  for (const [k, re] of URGENCY_WORDS) add("urgency", urgencyLabel(k), allMatches(t, re));
  for (const [k, re] of IMPACT_WORDS) add("impact", impactLabel(k), allMatches(t, re));
  for (const [k, re] of SINCE_WORDS) add("since", sinceLabel(k), allMatches(t, re));
  found.sort((a, b) => a.from - b.from || KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.to - b.from - (a.to - a.from));
  const out: Mark[] = [];
  for (const m of found) {
    const last = out.at(-1);
    if (last && m.from < last.to) {
      if (KIND_RANK[m.kind] < KIND_RANK[last.kind]) out[out.length - 1] = m;
      continue;
    }
    out.push(m);
  }
  return out;
}

/* ── Seen before ─────────────────────────────────────────── */

export type PastLike = { number: number; title: string; clientId: string | null; open: boolean; resolution?: string | null; category?: string | null; priority?: string };

const STOP = new Set(["a", "an", "the", "at", "in", "on", "for", "of", "to", "is", "are", "and", "with", "from", "by", "not", "no", "our", "their", "its", "it", "has", "have", "was", "were", "be", "been", "this", "that", "they", "she", "he", "we", "i", "my", "her", "his", "them", "there", "since", "again", "called", "says", "said", "please", "can", "cant", "can't", "just", "now", "today", "morning", "very", "all", "some"]);
const SAME: [RegExp, string][] = [
  [/\bwi[\s-]?fi\b/g, "wifi"],
  [/\be[\s-]?mails?\b/g, "email"],
  [/\b(pcs|computers?|laptops?|desktops?)\b/g, "pc"],
  [/\bprinters?\b/g, "printer"],
  [/\b(phones|cell ?phones?|cellphones?|mobiles?)\b/g, "phone"],
  [/\bcameras\b/g, "camera"],
  [/\brouters\b/g, "router"],
  [/\b(isn'?t working|not working|dead|offline|down|stopped working)\b/g, "down"],
];
export function words(text: string): string[] {
  let t = text.toLowerCase();
  for (const [re, to] of SAME) t = t.replace(re, to);
  return [
    ...new Set(
      t
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP.has(w)),
    ),
  ];
}

/** Earlier tickets that read like these notes: most shared words first, this client's before others'. */
export function similarTickets<T extends PastLike>(past: T[], text: string, clientId: string | null, limit = 4): T[] {
  const mine = new Set(words(text));
  if (mine.size < 2) return [];
  const newest = past.reduce((m, t) => Math.max(m, t.number), 0) || 1;
  return past
    .map((t) => {
      const theirs = words(t.title);
      const shared = theirs.filter((w) => mine.has(w)).length;
      const ok = shared >= 2 || (shared >= 1 && theirs.length <= 2 && shared === theirs.length);
      return { t, ok, score: shared / Math.max(2, theirs.length) + (clientId && t.clientId === clientId ? 0.6 : 0) + (t.number / newest) * 0.2 };
    })
    .filter((x) => x.ok)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.t);
}

/* ── The write-up, as the ticket's details ───────────────── */

export type Writeup = { wrong: string; happening: string; doing: string[]; howLong: string };
export const EMPTY_WRITEUP: Writeup = { wrong: "", happening: "", doing: [], howLong: "" };

export const HEADINGS = {
  wrong: "What's wrong",
  happening: "What's happening",
  doing: "What we're doing",
  howLong: "How long",
  notes: "Notes from the call",
} as const;

/**
 * Plain text with a heading per part, so it reads well everywhere (phone,
 * email, exports) and the console can still draw it as sections.
 * Kept within the 4 000 characters a ticket's details may hold: the notes go
 * last and are the first to be shortened.
 */
export function formatWriteup(w: Writeup, notes = "", max = 4000): string {
  const steps = w.doing.map((s) => s.trim()).filter(Boolean);
  const parts = [
    w.wrong.trim() && `${HEADINGS.wrong}\n${w.wrong.trim()}`,
    w.happening.trim() && `${HEADINGS.happening}\n${w.happening.trim()}`,
    steps.length > 0 && `${HEADINGS.doing}\n${steps.map((s, i) => `${i + 1}. ${s.replace(/^\d+[.)]\s*/, "")}`).join("\n")}`,
    w.howLong.trim() && `${HEADINGS.howLong}\n${w.howLong.trim()}`,
  ].filter(Boolean) as string[];
  if (!parts.length) return notes.trim().slice(0, max);
  const body = parts.join("\n\n");
  const room = max - body.length - HEADINGS.notes.length - 3;
  const n = notes.trim();
  if (!n || room < 40) return body.slice(0, max);
  return `${body}\n\n${HEADINGS.notes}\n${n.length > room ? `${n.slice(0, room - 1)}…` : n}`;
}

export type WriteupSection = { key: keyof typeof HEADINGS; title: string; body: string; steps?: string[] };

/** The parts of a written-up ticket, or null when the details are plain text. */
export function parseWriteup(details: string): WriteupSection[] | null {
  const byTitle = new Map(Object.entries(HEADINGS).map(([k, v]) => [v.toLowerCase(), k as keyof typeof HEADINGS]));
  const out: WriteupSection[] = [];
  let current: WriteupSection | null = null;
  for (const raw of details.split(/\r?\n/)) {
    const key = byTitle.get(raw.trim().replace(/:$/, "").toLowerCase());
    if (key) {
      current = { key, title: HEADINGS[key], body: "" };
      out.push(current);
    } else if (current) current.body += `${current.body ? "\n" : ""}${raw}`;
    else if (raw.trim()) return null; // text before the first heading: not a write-up
  }
  if (out.length < 2) return null;
  for (const s of out) {
    s.body = s.body.trim();
    if (s.key === "doing") {
      const steps = s.body.split("\n").map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean);
      if (steps.length) s.steps = steps;
    }
  }
  return out;
}

/** A title from the notes, for when there's no write-up: the first sentence, cut at a word. */
export function titleFromNotes(notes: string, max = 70): string {
  const first = notes.trim().split(/(?<=[.!?])\s|\n/)[0]?.trim() ?? "";
  let t = first.length > max ? first.slice(0, first.lastIndexOf(" ", max) > 20 ? first.lastIndexOf(" ", max) : max) : first;
  t = t.replace(/[\s.,;:!-]+$/, "");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

/** "45 min", "2 h", "2 h 30 min", "1 day 4 h". */
export function minutesWords(m: number): string {
  if (m < 60) return `${m} min`;
  if (m < 1440) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  const d = Math.floor(m / 1440);
  const h = Math.round((m % 1440) / 60);
  return `${d} day${d === 1 ? "" : "s"}${h ? ` ${h} h` : ""}`;
}

/* ── What Snag AI sends back ─────────────────────────────── */

/** While you type: quick reads of the notes, never a write-up. */
export type TicketAssist = {
  title: string | null;
  symptoms: string[];
  category: string | null;
  impact: Impact | null;
  urgency: Urgency | null;
  since: Since | null;
  ask: string[];
  desk: Desk | null;
};

/** The write-up, and what it decided along the way. */
export type TicketDraft = TicketAssist & {
  title: string;
  writeup: Writeup;
  /** Hands-on time to fix (plus travel for field jobs), in minutes. */
  estimateMin: number | null;
};

export type TicketAiResult<T> = { ok: true; result: T; provider: string } | { ok: false; error: string };

export const IMPACT_KEYS = IMPACTS.map((x) => x.key);
export const URGENCY_KEYS = URGENCIES.map((x) => x.key);
export const SINCE_KEYS = SINCE.map((x) => x.key);
