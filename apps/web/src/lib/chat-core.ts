/*
 * Chat, the shared part: types, mentions and commands. Kept free of any
 * client so the phone has an exact copy (apps/mobile/src/lib/chat-core.ts):
 * keep the two identical.
 *
 * Text tokens the UI turns into chips:
 *   @Firstname   a person      @SNG-1036   a ticket      @here   everyone in the conversation
 * Commands (a message starting with /):
 *   /assign SNG-1036 @John @Thandi   put people on a ticket (admins; the database checks)
 *   /status SNG-1036 on site         move a ticket along (its team or an admin)
 *   /log Router down at Marula !urgent   log a ticket from the conversation
 *   /sla SNG-1036                    post where a ticket's SLA stands
 *   /dm @John                        open a direct conversation
 */

export type ChatFile = { kind: "image" | "video" | "audio"; path: string; name?: string; mime?: string; size?: number; duration_ms?: number; width?: number; height?: number };

export type ChatChannel = { id: string; kind: "channel" | "dm"; name: string; topic: string | null; other: string | null; unread: number; lastAt: string | null };

export type ChatMessage = {
  id: string;
  channelId: string;
  author: string | null;
  body: string;
  kind: "text" | "command";
  files: ChatFile[];
  replyTo: string | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  reactedAt: string | null;
};

export type ChatReaction = { emoji: string; users: string[] };

/** A voice note written out by Snag AI (kept once, shared by everyone in the conversation). Keyed by the file's path. */
export type ChatTranscript = { path: string; language: string | null; body: string; english: string | null };

export type ChatPerson = { id: string; name: string; title?: string | null };

export const MESSAGE_COLS = "id, channel_id, author, body, kind, files, reply_to, created_at, edited_at, deleted_at, reacted_at";

export function messageFromRow(r: Record<string, unknown>): ChatMessage {
  return {
    id: r.id as string,
    channelId: r.channel_id as string,
    author: (r.author as string | null) ?? null,
    body: (r.body as string) ?? "",
    kind: r.kind === "command" ? "command" : "text",
    files: Array.isArray(r.files) ? (r.files as ChatFile[]) : [],
    replyTo: (r.reply_to as string | null) ?? null,
    createdAt: r.created_at as string,
    editedAt: (r.edited_at as string | null) ?? null,
    deletedAt: (r.deleted_at as string | null) ?? null,
    reactedAt: (r.reacted_at as string | null) ?? null,
  };
}

/** What the ticket picker needs to know about a ticket (each app maps its own ticket shape to this). */
export type TicketLike = { number: number; title: string; client?: string | null; open: boolean; mine: boolean; dueMs?: number | null };

/**
 * Tickets for "Mention a ticket" and # suggestions, the same on the console
 * and the phone. No search: open tickets only, yours first, most urgent
 * first. A search: a number ("1036", "SNG-1036", "#10") matches ticket
 * numbers (exact, then starting with, then containing); words match the
 * code, title and client (every word must appear), open before closed,
 * yours before others', newest first.
 */
export function pickTickets<T>(items: T[], query: string, see: (t: T) => TicketLike, limit: number): T[] {
  const q = query.trim().toLowerCase().replace(/^[#@]+/, "");
  const num = /^(?:sng-?)?(\d+)$/.exec(q)?.[1];
  const words = q.split(/\s+/).filter(Boolean);
  const scored: { score: number; n: number; t: T }[] = [];
  for (const t of items) {
    const v = see(t);
    let score: number;
    if (!q) {
      if (!v.open) continue;
      scored.push({ score: (v.mine ? 0 : 1) * 1e15 + (v.dueMs ?? 9e14), n: v.number, t });
      continue;
    }
    if (num) {
      const s = String(v.number);
      if (s === num) score = 0;
      else if (s.startsWith(num)) score = 1;
      else if (s.includes(num)) score = 2;
      else continue;
    } else {
      const hay = `sng-${v.number} ${v.title} ${v.client ?? ""}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) continue;
      score = v.title.toLowerCase().startsWith(words[0]!) ? 3 : 4;
    }
    scored.push({ score: score * 10 + (v.open ? 0 : 5) + (v.mine ? 0 : 1), n: v.number, t });
  }
  return scored.sort((a, b) => a.score - b.score || b.n - a.n).slice(0, limit).map((x) => x.t);
}

/** Limits, the same as the database's (it checks them again). */
export const LIMITS = { image: 10 * 1024 * 1024, video: 25 * 1024 * 1024, audio: 10 * 1024 * 1024, voiceMs: 180_000, files: 6 } as const;

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "✅", "👀"];
export const EMOJIS = [
  "👍", "👎", "👏", "🙌", "🙏", "💪", "👌", "🤝",
  "❤️", "🔥", "🎉", "✅", "❌", "⚠️", "👀", "💯",
  "😀", "😂", "🙂", "😉", "😍", "🤔", "😅", "😬",
  "😮", "😢", "😡", "🥳", "😴", "🤯", "🫡", "😎",
  "🚗", "🛠️", "📞", "💻", "📦", "📍", "⏰", "☕",
];

/* ── Mentions ─────────────────────────────────────────────── */

export const TOKEN = /(@[A-Za-z]+-\d+|@[A-Za-z][A-Za-z'’-]*)/g;
export const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** Map lower-case first names (and full names without spaces) to people. First come, first served on clashes. */
export function nameIndex(people: ChatPerson[]) {
  const map = new Map<string, ChatPerson>();
  for (const p of people) {
    const first = firstName(p.name).toLowerCase();
    if (!map.has(first)) map.set(first, p);
    map.set(p.name.replace(/\s+/g, "").toLowerCase(), p);
  }
  return map;
}

export function mentionedIds(text: string, index: Map<string, ChatPerson>) {
  return [...text.matchAll(/@([A-Za-z][A-Za-z'’-]*)/g)].map((m) => index.get(m[1]!.toLowerCase())?.id).filter((x): x is string => Boolean(x));
}

/** "Thandi Nkosi" → "@Thandi", unless another person shares the first name, then "@ThandiNkosi". */
export function mentionFor(p: ChatPerson, people: ChatPerson[]) {
  const first = firstName(p.name);
  const clash = people.some((o) => o.id !== p.id && firstName(o.name).toLowerCase() === first.toLowerCase());
  return `@${clash ? p.name.replace(/\s+/g, "") : first}`;
}

/* ── Commands ─────────────────────────────────────────────── */

export type Command = { name: string; usage: string; hint: string };
export const COMMANDS: Command[] = [
  { name: "assign", usage: "/assign SNG-1036 @John", hint: "Put people on a ticket" },
  { name: "status", usage: "/status SNG-1036 on site", hint: "Move a ticket along" },
  { name: "log", usage: "/log Router down at Marula !urgent", hint: "Log a ticket from here" },
  { name: "sla", usage: "/sla SNG-1036", hint: "Post where a ticket's SLA stands" },
  { name: "dm", usage: "/dm @John", hint: "Open a direct conversation" },
];

export const STATUS_WORDS: Record<string, string> = {
  new: "new",
  open: "new",
  working: "in_progress",
  "in progress": "in_progress",
  progress: "in_progress",
  "en route": "en_route",
  "on the way": "en_route",
  route: "en_route",
  "on site": "on_site",
  onsite: "on_site",
  site: "on_site",
  waiting: "waiting_client",
  client: "waiting_client",
  "waiting on client": "waiting_client",
  "third party": "third_party",
  "3rd party": "third_party",
  vendor: "third_party",
  done: "done",
  closed: "done",
  close: "done",
  fixed: "done",
};
export const STATUS_LABEL: Record<string, string> = { new: "New", in_progress: "In progress", en_route: "En route", on_site: "On site", waiting_client: "Waiting on client", third_party: "Waiting on third party", done: "Closed" };
export const PRIORITY_WORDS = ["immediate", "urgent", "high", "medium", "low"] as const;

export type ParsedCommand =
  | { name: "assign"; ticket: number; people: string[] }
  | { name: "status"; ticket: number; status: string }
  | { name: "log"; title: string; priority: (typeof PRIORITY_WORDS)[number] }
  | { name: "sla"; ticket: number }
  | { name: "dm"; person: string }
  | { name: "error"; message: string };

const ticketNo = (s: string | undefined) => {
  const m = s?.match(/^@?(?:SNG-)?(\d{3,7})$/i);
  return m ? Number(m[1]) : null;
};

/** Reads a /command. People are resolved by @mention; the database still decides what's allowed. */
export function parseCommand(text: string, index: Map<string, ChatPerson>): ParsedCommand | null {
  const m = text.trim().match(/^\/(\w+)\s*([\s\S]*)$/);
  if (!m) return null;
  const name = m[1]!.toLowerCase();
  const rest = m[2]!.trim();
  const words = rest.split(/\s+/).filter(Boolean);
  switch (name) {
    case "assign": {
      const ticket = ticketNo(words[0]);
      const people = mentionedIds(rest, index);
      if (!ticket || !people.length) return { name: "error", message: "Try /assign SNG-1036 @John" };
      return { name: "assign", ticket, people };
    }
    case "status": {
      const ticket = ticketNo(words[0]);
      const status = STATUS_WORDS[words.slice(1).join(" ").toLowerCase()];
      if (!ticket || !status) return { name: "error", message: "Try /status SNG-1036 on site (new, working, en route, on site, waiting, third party, done)" };
      return { name: "status", ticket, status };
    }
    case "log": {
      const bang = rest.match(/!(immediate|urgent|high|medium|low)\b/i);
      const title = rest.replace(/!(immediate|urgent|high|medium|low)\b/i, "").trim();
      if (title.length < 3) return { name: "error", message: "Try /log Router down at Marula !urgent" };
      return { name: "log", title: title.slice(0, 160), priority: (bang?.[1]?.toLowerCase() ?? "medium") as (typeof PRIORITY_WORDS)[number] };
    }
    case "sla": {
      const ticket = ticketNo(words[0]);
      return ticket ? { name: "sla", ticket } : { name: "error", message: "Try /sla SNG-1036" };
    }
    case "dm": {
      const person = mentionedIds(rest, index)[0];
      return person ? { name: "dm", person } : { name: "error", message: "Try /dm @John" };
    }
    default:
      return { name: "error", message: `Unknown command /${name}. Try ${COMMANDS.map((c) => `/${c.name}`).join(", ")}.` };
  }
}

/** "2h 14m left", "35m over", "Paused". */
export function slaWords(dueAt: string, pausedAt: string | null, closedAt: string | null, now = Date.now()) {
  if (closedAt) return "closed";
  const at = pausedAt ? new Date(pausedAt).getTime() : now;
  const ms = new Date(dueAt).getTime() - at;
  const min = Math.round(Math.abs(ms) / 60000);
  const t = min >= 1440 ? `${Math.floor(min / 1440)}d ${Math.floor((min % 1440) / 60)}h` : min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
  return pausedAt ? `paused with ${t} left` : ms >= 0 ? `${t} left` : `${t} over`;
}

/** Day headings: Today, Yesterday, or the date. */
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const key = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
  const y = new Date(now.getTime() - 86400000);
  if (key(d) === key(now)) return "Today";
  if (key(d) === key(y)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { timeZone: "Africa/Johannesburg", weekday: "long", day: "numeric", month: "long" });
}
export const clockOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });

export const fileKind = (mime: string): ChatFile["kind"] | null => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : null);
export const sizeLabel = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
