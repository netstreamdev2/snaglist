import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * The PA tools' data (2026-12-08): the diary (calendar_events) and the
 * notepad (notes). Exact copy on the console and the phone
 * (apps/web/src/lib and apps/mobile/src/lib): keep them identical.
 *
 * Diary: entries an admin keeps for themselves or for someone else (the
 * CEO's diary, kept by the PA); the person it's for sees it too, and an
 * optional reminder is pushed to their phone some minutes before. Ticket
 * due times and follow-ups are drawn in by each app from what it already
 * has; they aren't stored here.
 * Notes: an admin's own notepad, private to the writer, optionally about a
 * person, a client or a ticket; pinned ones first.
 * Row-level security decides everything; these only read and write as the
 * signed-in person.
 */

export type DiaryKind = "meeting" | "call" | "visit" | "deadline" | "personal" | "other";

export const DIARY_KINDS: { key: DiaryKind; label: string; hue: string }[] = [
  { key: "meeting", label: "Meeting", hue: "#1a4f43" },
  { key: "call", label: "Call", hue: "#2563a8" },
  { key: "visit", label: "Visit", hue: "#b45309" },
  { key: "deadline", label: "Deadline", hue: "#b3261e" },
  { key: "personal", label: "Personal", hue: "#6b4fa0" },
  { key: "other", label: "Other", hue: "#5e6a64" },
];

export const REMIND_CHOICES: { minutes: number | null; label: string }[] = [
  { minutes: null, label: "No reminder" },
  { minutes: 0, label: "When it starts" },
  { minutes: 10, label: "10 min before" },
  { minutes: 30, label: "30 min before" },
  { minutes: 60, label: "1 hour before" },
  { minutes: 1440, label: "A day before" },
];

export type DiaryEntry = {
  id: string;
  createdBy: string | null;
  forUser: string;
  title: string;
  kind: DiaryKind;
  startsAtMs: number;
  endsAtMs: number | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  clientId: string | null;
  ticketId: string | null;
  remindMinutes: number | null;
};

export type DiaryInput = Omit<DiaryEntry, "id" | "createdBy">;

export type Note = {
  id: string;
  title: string | null;
  body: string;
  aboutUser: string | null;
  clientId: string | null;
  ticketId: string | null;
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
};

export type NoteInput = Pick<Note, "title" | "body" | "aboutUser" | "clientId" | "ticketId" | "pinned">;

const DIARY_COLS = "id, created_by, for_user, title, kind, starts_at, ends_at, all_day, location, notes, client_id, ticket_id, remind_minutes";
const NOTE_COLS = "id, title, body, about_user, client_id, ticket_id, pinned, created_at, updated_at";

const kindOf = (v: unknown): DiaryKind => (DIARY_KINDS.some((k) => k.key === v) ? (v as DiaryKind) : "other");
const ms = (v: unknown) => (typeof v === "string" && v ? Date.parse(v) : null);
const iso = (v: number | null) => (v === null ? null : new Date(v).toISOString());
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function entryFromRow(r: Record<string, unknown>): DiaryEntry {
  return {
    id: String(r.id),
    createdBy: str(r.created_by),
    forUser: String(r.for_user),
    title: String(r.title ?? ""),
    kind: kindOf(r.kind),
    startsAtMs: ms(r.starts_at) ?? 0,
    endsAtMs: ms(r.ends_at),
    allDay: r.all_day === true,
    location: str(r.location),
    notes: str(r.notes),
    clientId: str(r.client_id),
    ticketId: str(r.ticket_id),
    remindMinutes: typeof r.remind_minutes === "number" ? r.remind_minutes : null,
  };
}

export function noteFromRow(r: Record<string, unknown>): Note {
  return {
    id: String(r.id),
    title: str(r.title),
    body: String(r.body ?? ""),
    aboutUser: str(r.about_user),
    clientId: str(r.client_id),
    ticketId: str(r.ticket_id),
    pinned: r.pinned === true,
    createdAtMs: ms(r.created_at) ?? 0,
    updatedAtMs: ms(r.updated_at) ?? 0,
  };
}

/** The database's refusals are worded for people; anything technical becomes a plain retry. */
const said = (e: { message?: string } | null) => (e ? (e.message && !/violates|permission denied|row-level|column|syntax/i.test(e.message) ? e.message : "That didn't save. Try again.") : null);

/** Diary entries you can see (yours, and the ones you keep for others) between two times. */
export async function loadDiary(sb: SupabaseClient, orgId: string, fromMs: number, toMs: number): Promise<DiaryEntry[]> {
  const { data } = await sb
    .from("calendar_events")
    .select(DIARY_COLS)
    .eq("org_id", orgId)
    .gte("starts_at", new Date(fromMs).toISOString())
    .lt("starts_at", new Date(toMs).toISOString())
    .order("starts_at")
    .limit(1000);
  return ((data ?? []) as Record<string, unknown>[]).map(entryFromRow);
}

export async function saveDiaryEntry(sb: SupabaseClient, orgId: string, input: DiaryInput, id?: string): Promise<string | null> {
  const title = input.title.trim();
  if (title.length < 2) return "Give it a title.";
  if (input.endsAtMs !== null && input.endsAtMs < input.startsAtMs) return "It can't end before it starts.";
  const row = {
    for_user: input.forUser,
    title: title.slice(0, 200),
    kind: input.kind,
    starts_at: new Date(input.startsAtMs).toISOString(),
    ends_at: iso(input.endsAtMs),
    all_day: input.allDay,
    location: input.location?.trim().slice(0, 300) || null,
    notes: input.notes?.trim().slice(0, 4000) || null,
    client_id: input.clientId,
    ticket_id: input.ticketId,
    remind_minutes: input.remindMinutes,
  };
  const { error } = id ? await sb.from("calendar_events").update(row).eq("id", id) : await sb.from("calendar_events").insert({ org_id: orgId, ...row });
  return said(error);
}

export async function deleteDiaryEntry(sb: SupabaseClient, id: string): Promise<string | null> {
  const { error } = await sb.from("calendar_events").delete().eq("id", id);
  return said(error);
}

/** Your notes, pinned first, then the most recently changed. */
export async function loadNotes(sb: SupabaseClient, orgId: string): Promise<Note[]> {
  const { data } = await sb.from("notes").select(NOTE_COLS).eq("org_id", orgId).order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(500);
  return ((data ?? []) as Record<string, unknown>[]).map(noteFromRow);
}

export async function saveNote(sb: SupabaseClient, orgId: string, input: NoteInput, id?: string): Promise<{ id: string } | { error: string }> {
  const body = input.body.slice(0, 20000);
  const title = input.title?.trim().slice(0, 200) || null;
  if (!title && !body.trim()) return { error: "Write something first." };
  const row = { title, body, about_user: input.aboutUser, client_id: input.clientId, ticket_id: input.ticketId, pinned: input.pinned };
  const res = id ? await sb.from("notes").update(row).eq("id", id).select("id").single() : await sb.from("notes").insert({ org_id: orgId, ...row }).select("id").single();
  if (res.error || !res.data) return { error: said(res.error) ?? "That didn't save. Try again." };
  return { id: String(res.data.id) };
}

export async function deleteNote(sb: SupabaseClient, id: string): Promise<string | null> {
  const { error } = await sb.from("notes").delete().eq("id", id);
  return said(error);
}

/** "Call the bank" from a note's title, or its first line. */
export function noteHeading(n: Pick<Note, "title" | "body">) {
  return n.title?.trim() || n.body.trim().split("\n")[0]!.slice(0, 120) || "Untitled";
}

/* ── Dates (local to the device; the diary is about wall-clock days) ── */

export const dayStart = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
export const addDays = (ms: number, n: number) => {
  const d = new Date(ms);
  d.setDate(d.getDate() + n);
  return d.getTime();
};
/** Monday of the week that holds `ms`. */
export const weekStart = (ms: number) => {
  const d = new Date(dayStart(ms));
  const back = (d.getDay() + 6) % 7;
  return addDays(d.getTime(), -back);
};
export const sameDay = (a: number, b: number) => dayStart(a) === dayStart(b);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

export const clockOf = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** "Mon 8 Dec" */
export const dayLabel = (ms: number) => {
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
/** "Today", "Tomorrow", "Yesterday" or "Mon 8 Dec". */
export const dayWord = (ms: number, nowMs: number) => {
  const diff = Math.round((dayStart(ms) - dayStart(nowMs)) / 86_400_000);
  return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : dayLabel(ms);
};
/** "09:00–10:30", "09:00" or "All day". */
export const timeSpan = (e: Pick<DiaryEntry, "allDay" | "startsAtMs" | "endsAtMs">) => (e.allDay ? "All day" : e.endsAtMs ? `${clockOf(e.startsAtMs)}–${clockOf(e.endsAtMs)}` : clockOf(e.startsAtMs));
