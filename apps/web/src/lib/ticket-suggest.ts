/*
 * Smart suggestions while logging a ticket, from the workspace's earlier
 * tickets. Typing "wifi" offers "Wi-Fi down at reception" (logged 3 times,
 * Field · Incident · High), so repeat issues get the same title, desk,
 * category and priority and the list stays tidy. It also spots the same
 * issue already open for the same client, so nobody logs it twice.
 *
 * Pure functions, no I/O: each app maps its own tickets to PastTicket.
 * EXACT COPY in apps/web/src/lib and apps/mobile/src/lib: keep them identical.
 */

export type PastTicket = {
  number: number;
  title: string;
  desk: "support" | "field" | "dev";
  priority: string;
  category: string | null;
  client: string | null;
  clientId: string | null;
  open: boolean;
};

export type TicketSuggestion = {
  key: string;
  /** The way it's usually written (the most common spelling, newest on a tie). */
  title: string;
  desk: PastTicket["desk"];
  priority: string;
  category: string | null;
  /** How many earlier tickets look like this. */
  count: number;
  lastNumber: number;
  /** Logged for the client picked now before. */
  sameClient: boolean;
  /** The same issue is open for that client right now: maybe add to it instead. */
  openHere: { number: number; title: string } | null;
};

const STOP = new Set(["a", "an", "the", "at", "in", "on", "for", "of", "to", "is", "are", "and", "with", "from", "by", "not", "no", "our", "their", "its", "it"]);
const SAME: [RegExp, string][] = [
  [/\bwi[\s-]?fi\b/g, "wifi"],
  [/\be[\s-]?mail\b/g, "email"],
  [/\bpcs\b/g, "pc"],
  [/\bprinters\b/g, "printer"],
  [/\bphones\b/g, "phone"],
  [/\bcameras\b/g, "camera"],
  [/\bisn'?t working\b|\bnot working\b|\bdead\b|\boffline\b/g, "down"],
];

/** The words that matter, in order: "Wi-Fi is down at Reception!" → "wifi down reception". */
export function ticketWords(title: string): string[] {
  let t = title.toLowerCase();
  for (const [re, to] of SAME) t = t.replace(re, to);
  return t
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));
}

const most = <T,>(xs: T[]): T => {
  const n = new Map<T, number>();
  let best = xs[0] as T;
  for (const x of xs) {
    n.set(x, (n.get(x) ?? 0) + 1);
    if (n.get(x)! > n.get(best)!) best = x;
  }
  return best;
};

/**
 * Up to `limit` suggestions for what's typed so far. With nothing typed but a
 * client picked: that client's usual issues. Never suggests exactly what's
 * already in the box.
 */
export function suggestTickets(past: PastTicket[], draft: { title: string; clientId?: string | null; client?: string | null }, limit = 4): TicketSuggestion[] {
  const q = ticketWords(draft.title);
  const clientName = draft.client?.trim().toLowerCase() || null;
  const forClient = (t: PastTicket) => Boolean((draft.clientId && t.clientId === draft.clientId) || (clientName && t.client?.trim().toLowerCase() === clientName));
  if (!q.length && !draft.clientId && !clientName) return [];

  // Group earlier tickets that say the same thing.
  const groups = new Map<string, PastTicket[]>();
  for (const t of past) {
    const words = ticketWords(t.title);
    if (words.length === 0) continue;
    const key = words.join(" ");
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }

  const typed = q.join(" ");
  const newest = past.reduce((m, t) => Math.max(m, t.number), 0) || 1;
  const out: { s: TicketSuggestion; score: number }[] = [];
  for (const [key, list] of groups) {
    if (key === typed) continue;
    const words = key.split(" ");
    // Every word typed must start some word of theirs ("wif dow" finds "wifi down").
    const hits = q.every((w) => words.some((x) => x.startsWith(w)));
    const mine = list.filter(forClient);
    if (q.length ? !hits : mine.length === 0) continue;
    const sorted = [...list].sort((a, b) => b.number - a.number);
    const spelled = most(sorted.map((t) => t.title.trim().replace(/\s+/g, " ")));
    const open = mine.filter((t) => t.open).sort((a, b) => b.number - a.number)[0];
    const lastNumber = sorted[0]!.number;
    const score =
      list.length * 2 + // common issues first
      mine.length * 4 + // this client's issues before others'
      (q.length && key.startsWith(typed) ? 3 : 0) + // reads the same from the start
      (lastNumber / newest) * 2; // a little for recent
    out.push({
      score,
      s: {
      key,
      title: spelled,
      desk: most(sorted.map((t) => t.desk)),
      priority: most(sorted.map((t) => t.priority)),
      category: most(sorted.map((t) => t.category)),
      count: list.length,
      lastNumber,
      sameClient: mine.length > 0,
      openHere: open ? { number: open.number, title: open.title } : null,
      },
    });
  }
  return out
    .sort((a, b) => b.score - a.score || b.s.lastNumber - a.s.lastNumber)
    .slice(0, limit)
    .map((x) => x.s);
}

/** The same issue already open for this client (what's typed now, word for word or nearly). */
export function openDuplicate(past: PastTicket[], draft: { title: string; clientId?: string | null; client?: string | null }): PastTicket | null {
  const q = ticketWords(draft.title);
  if (q.length < 2) return null;
  const clientName = draft.client?.trim().toLowerCase() || null;
  if (!draft.clientId && !clientName) return null;
  const mine = new Set(q);
  let best: { t: PastTicket; overlap: number } | null = null;
  for (const t of past) {
    if (!t.open) continue;
    if (!((draft.clientId && t.clientId === draft.clientId) || (clientName && t.client?.trim().toLowerCase() === clientName))) continue;
    const theirs = new Set(ticketWords(t.title));
    const both = [...mine].filter((w) => theirs.has(w)).length;
    const overlap = both / Math.max(mine.size, theirs.size);
    if (overlap >= 0.6 && (!best || overlap > best.overlap)) best = { t, overlap };
  }
  return best?.t ?? null;
}

/* ── How hot is it? ───────────────────────────────────────── */

export type Level = "immediate" | "urgent" | "high" | "medium" | "low";
const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2, urgent: 3, immediate: 4 };

// What the words in a title usually mean for priority.
const HOT: [RegExp, Level, string][] = [
  [/\b(outage|whole (site|office|building|company)|everyone|all (users|staff|sites)|nobody can|network down|server down|no internet|ransomware|hack(ed)?|breach|virus|fire|flood(ed|ing)?)\b/, "immediate", "it's critical"],
  [/\b(down|not working|offline|dead|no (signal|power|connection|network)|can'?t (log ?in|print|connect|work|access)|cannot (log ?in|print|connect|work|access)|failed|crash(ed|ing)?|broken)\b/, "urgent", "something is down"],
  [/\b(slow|intermittent|drop(s|ping)?|keeps|sometimes|error)\b/, "high", "it's unreliable"],
  [/\b(request|question|how (do|to)|new (user|laptop|account|starter)|set ?up|install|training|when you can|whenever|quote|move|add)\b/, "low", "it's a request"],
];
// When there's no history yet: a sensible starting point per category.
const BY_CATEGORY: Record<string, Level> = {
  Incident: "high",
  Problem: "medium",
  "Change Management": "medium",
  Installation: "low",
  "Preventative Maintenance": "low",
  "Follow up": "low",
};

/**
 * A priority guess from the category and the words in the title, for the
 * form to move to on its own (people can always change it). The category
 * sets the base (how this workspace usually logs it, else a default); words
 * like "down" or "outage" raise it, "request" or "install" lower a calm one.
 */
export function guessPriority(past: PastTicket[], draft: { title: string; category: string | null }): { level: Level; why: string } | null {
  let base: { level: Level; why: string } | null = null;
  if (draft.category) {
    const same = past.filter((t) => t.category === draft.category && t.priority in RANK);
    if (same.length >= 3) base = { level: most(same.map((t) => t.priority)) as Level, why: `${draft.category} is usually logged ${most(same.map((t) => t.priority))}` };
    else if (BY_CATEGORY[draft.category]) base = { level: BY_CATEGORY[draft.category]!, why: `${draft.category}` };
  }
  let t = draft.title.toLowerCase();
  for (const [re, to] of SAME) if (to === "wifi" || to === "email") t = t.replace(re, to);
  const word = HOT.find(([re]) => re.test(t));
  if (!word) return base;
  const [re, level, why] = word;
  const said = re.exec(t)?.[0] ?? "";
  if (level === "low") return base && RANK[base.level] > RANK.medium ? base : { level: "low", why: `“${said}”: ${why}` };
  if (!base || RANK[level] > RANK[base.level]) return { level, why: `“${said}”: ${why}` };
  return base;
}
