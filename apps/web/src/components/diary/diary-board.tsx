"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import { addDays, clockOf, dayLabel, dayStart, dayWord, deleteDiaryEntry, DIARY_KINDS, loadDiary, REMIND_CHOICES, saveDiaryEntry, sameDay, timeSpan, weekStart, type DiaryEntry, type DiaryKind } from "@/lib/diary";
import { useLive } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/primitives";
import { FilterSelect } from "@/components/ui/filter-select";
import { goCls, goStyle } from "@/components/clients/glass-bits";
import { IconBell, IconChevronDown, IconClose, IconPlus, IconTicket } from "@/components/icons";
import { isClosed } from "@/lib/mock-data";

/*
 * The diary on the console (2026-12-08), one of the PA tools; the phone's
 * app/diary.tsx is its twin. A week at a time: every entry you can see
 * (your own diary, and the diaries you keep for others, like the CEO's),
 * plus your tickets falling due, drawn in. Admins add and change entries
 * (for themselves or anyone in the workspace), with a reminder pushed to
 * that person's phone. Glass; entries rise in when the week changes; the
 * sheet grows from the button. Words wrap, never cut off.
 */

const kindOf = (k: DiaryKind) => DIARY_KINDS.find((x) => x.key === k)!;
const pad = (n: number) => String(n).padStart(2, "0");
const dateValue = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function DiaryBoard({ orgId, me, isAdmin }: { orgId: string; me: string; isAdmin: boolean }) {
  const { people, tickets, nowMs } = useLive();
  const [week, setWeek] = useState(() => weekStart(nowMs));
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<{ entry: DiaryEntry | null; day: number } | null>(null);
  const [whose, setWhose] = useState<string>("all");
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    void loadDiary(createClient(), orgId, addDays(week, -7), addDays(week, 14)).then((e) => alive && setEntries(e));
    return () => {
      alive = false;
    };
  }, [orgId, week, version]);

  useEffect(() => {
    const sb = createClient();
    let timer: number | undefined;
    const ch = sb
      .channel(`diary:${orgId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events", filter: `org_id=eq.${orgId}` }, () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(reload, 250);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void sb.removeChannel(ch);
    };
  }, [orgId, reload]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const diaries = useMemo(() => {
    const ids = new Set((entries ?? []).map((e) => e.forUser));
    return [...ids].filter((id) => id !== me);
  }, [entries, me]);
  const shown = (entries ?? []).filter((e) => whose === "all" || (whose === "mine" ? e.forUser === me : e.forUser === whose));
  const due = tickets.filter((t) => !isClosed(t.status) && !t.closedAt && t.dueAtMs !== undefined && t.waiting?.kind !== "third_party" && (t.team?.includes(me) || t.assignee === me));

  return (
    <div className="mx-auto grid max-w-[1480px] gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.18em] text-ink-3 uppercase [animation:rise_.5s_var(--ease-soft)_both]">Diary</p>
          <h1 className="font-display mt-1 text-[clamp(32px,3.6vw,46px)] leading-[1.04] font-[420] tracking-[-0.02em] text-ink [animation:rise_.55s_var(--ease-soft)_both]">
            {dayLabel(days[0]!)} <span className="display-italic text-forest-700">to</span> {dayLabel(days[6]!)}
          </h1>
          <p className="mt-1.5 max-w-2xl text-[14.5px] text-ink-2 [animation:rise_.6s_var(--ease-soft)_.15s_both]">
            {isAdmin ? "Meetings, calls and deadlines: yours, and the diaries you keep for others. Reminders go to their phone." : "What's in your diary. An admin can add things for you; your phone reminds you."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {diaries.length > 0 && (
            <FilterSelect
              label="Whose diary"
              value={whose}
              fallback="all"
              onChange={setWhose}
              options={[{ value: "all", label: "Everything I can see" }, { value: "mine", label: "Mine" }, ...diaries.map((id) => ({ value: id, label: `${people[id]?.name ?? "Someone"}'s` }))]}
            />
          )}
          <span className="glass-inset flex items-center gap-1 rounded-2xl p-1">
            <button type="button" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week" className="grid size-9 place-items-center rounded-xl text-ink-2 hover:bg-paper">
              <IconChevronDown size={17} className="rotate-90" />
            </button>
            <button type="button" onClick={() => setWeek(weekStart(nowMs))} className="h-9 rounded-xl px-3 text-[13px] font-semibold text-ink-2 hover:bg-paper">
              This week
            </button>
            <button type="button" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week" className="grid size-9 place-items-center rounded-xl text-ink-2 hover:bg-paper">
              <IconChevronDown size={17} className="-rotate-90" />
            </button>
          </span>
          {isAdmin && (
            <button type="button" onClick={() => setEditing({ entry: null, day: sameDay(nowMs, week) || (nowMs > week && nowMs < addDays(week, 7)) ? dayStart(nowMs) : week })} className={cn(goCls, "h-11 rounded-2xl px-5 text-[14.5px]")} style={goStyle}>
              <IconPlus size={17} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
              Add to the diary
              <span className="shine" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <section key={week} aria-label="The week" className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {days.map((d, i) => {
          const today = sameDay(d, nowMs);
          const list = shown.filter((e) => sameDay(e.startsAtMs, d)).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAtMs - b.startsAtMs);
          const ticketsDue = due.filter((t) => sameDay(t.dueAtMs!, d));
          return (
            <div key={d} className={cn("glass flex min-h-[220px] flex-col gap-2 rounded-[22px] p-3 [animation:rise_.45s_var(--ease-soft)_both]", today && "shadow-[inset_0_0_0_2px_var(--color-forest-700)]")} style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-baseline justify-between gap-2 px-1">
                <p className={cn("text-[13px] font-semibold", today ? "text-forest-700" : "text-ink")}>{dayWord(d, nowMs)}</p>
                {isAdmin && (
                  <button type="button" onClick={() => setEditing({ entry: null, day: d })} aria-label={`Add to ${dayLabel(d)}`} className="grid size-7 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-paper hover:text-forest-700">
                    <IconPlus size={14} />
                  </button>
                )}
              </div>
              {entries === null ? (
                <div className="glass-inset h-14 rounded-2xl motion-safe:animate-pulse" />
              ) : (
                <>
                  {list.map((e) => (
                    <EntryCard key={e.id} e={e} me={me} people={people} canEdit={isAdmin && e.createdBy === me} onOpen={() => setEditing({ entry: e, day: d })} />
                  ))}
                  {ticketsDue.map((t) => (
                    <Link key={t.id} href={`/tickets?ticket=${t.code}`} className="glass-inset flex items-start gap-2 rounded-xl px-2.5 py-2 text-[12.5px] leading-snug text-ink-2 transition-colors hover:bg-paper">
                      <IconTicket size={14} className="mt-0.5 shrink-0 text-ink-3" />
                      <span className="min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-ink">{t.code}</span> {t.title}
                        <span className="block font-mono text-[10.5px] text-ink-3">SLA due {clockOf(t.dueAtMs!)}</span>
                      </span>
                    </Link>
                  ))}
                  {!list.length && !ticketsDue.length && <p className="px-1 text-[12.5px] text-ink-3">Nothing.</p>}
                </>
              )}
            </div>
          );
        })}
      </section>

      {editing && <EntrySheet key={editing.entry?.id ?? `new-${editing.day}`} orgId={orgId} me={me} entry={editing.entry} day={editing.day} nowMs={nowMs} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), reload())} />}
    </div>
  );
}

function EntryCard({ e, me, people, canEdit, onOpen }: { e: DiaryEntry; me: string; people: ReturnType<typeof useLive>["people"]; canEdit: boolean; onOpen: () => void }) {
  const k = kindOf(e.kind);
  const other = e.forUser !== me ? e.forUser : e.createdBy && e.createdBy !== me ? e.createdBy : null;
  const body = (
    <>
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[11px] font-semibold text-ink">{timeSpan(e)}</span>
        <span className="rounded-md px-1.5 py-px text-[10.5px] font-semibold" style={{ color: k.hue, background: `color-mix(in oklab, ${k.hue} 12%, transparent)` }}>
          {k.label}
        </span>
        {e.remindMinutes !== null && <IconBell size={12} className="text-forest-700" aria-label="Reminder set" />}
      </span>
      <span className="mt-1 block text-[13.5px] leading-snug font-semibold text-ink">{e.title}</span>
      {e.location && <span className="block text-[12px] leading-snug text-ink-2">{e.location}</span>}
      {other && (
        <span className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-ink-3">
          <Avatar id={other} size={16} />
          {e.forUser !== me ? `${people[e.forUser]?.name.split(" ")[0] ?? "Someone"}'s diary` : `Added by ${people[other]?.name.split(" ")[0] ?? "someone"}`}
        </span>
      )}
    </>
  );
  const cls = "relative block w-full overflow-hidden rounded-2xl bg-paper/85 py-2 pr-2.5 pl-3.5 text-left shadow-[inset_0_0_0_1px_rgb(16_36_31/0.06)]";
  const bar = <span aria-hidden="true" className="absolute inset-y-2 left-1.5 w-[3px] rounded-full" style={{ background: k.hue }} />;
  return canEdit ? (
    <button type="button" onClick={onOpen} className={cn(cls, "transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[inset_0_0_0_1px_rgb(16_36_31/0.06),0_12px_24px_-14px_rgb(10_33_28/0.45)]")}>
      {bar}
      {body}
    </button>
  ) : (
    <div className={cls}>
      {bar}
      {body}
    </div>
  );
}

function EntrySheet({ orgId, me, entry, day, nowMs, onClose, onSaved }: { orgId: string; me: string; entry: DiaryEntry | null; day: number; nowMs: number; onClose: () => void; onSaved: () => void }) {
  const { people } = useLive();
  const dialog = useRef<HTMLDialogElement>(null);
  const startDefault = entry?.startsAtMs ?? (sameDay(day, nowMs) ? Math.ceil((nowMs + 60_000) / 900_000) * 900_000 : day + 9 * 3600_000);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [kind, setKind] = useState<DiaryKind>(entry?.kind ?? "meeting");
  const [forUser, setForUser] = useState(entry?.forUser ?? me);
  const [date, setDate] = useState(dateValue(startDefault));
  const [time, setTime] = useState(clockOf(startDefault));
  const [length, setLength] = useState<string>(entry ? (entry.endsAtMs ? String(Math.round((entry.endsAtMs - entry.startsAtMs) / 60000)) : "none") : "60");
  const [allDay, setAllDay] = useState(entry?.allDay ?? false);
  const [location, setLocation] = useState(entry?.location ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [remind, setRemind] = useState<string>(entry ? (entry.remindMinutes === null ? "none" : String(entry.remindMinutes)) : "10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const everyone = Object.values(people)
    .filter((p) => /^[0-9a-f-]{36}$/.test(p.id))
    .sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)));
  const startMs = (() => {
    const [y, m, dd] = date.split("-").map(Number);
    const [h, mi] = time.split(":").map(Number);
    return new Date(y!, (m ?? 1) - 1, dd ?? 1, allDay ? 0 : (h ?? 9), allDay ? 0 : (mi ?? 0)).getTime();
  })();

  const save = async () => {
    setBusy(true);
    setError(null);
    const mins = length === "none" ? null : Number(length);
    const err = await saveDiaryEntry(
      createClient(),
      orgId,
      { forUser, title, kind, startsAtMs: startMs, endsAtMs: allDay || mins === null ? null : startMs + mins * 60000, allDay, location: location || null, notes: notes || null, clientId: entry?.clientId ?? null, ticketId: entry?.ticketId ?? null, remindMinutes: remind === "none" ? null : Number(remind) },
      entry?.id,
    );
    setBusy(false);
    if (err) return setError(err);
    onSaved();
  };
  const remove = async () => {
    if (!entry) return;
    setBusy(true);
    const err = await deleteDiaryEntry(createClient(), entry.id);
    setBusy(false);
    if (err) return setError(err);
    onSaved();
  };

  const field = "glass-inset h-11 w-full rounded-xl px-3 text-[14px] text-ink outline-none focus:shadow-[0_0_0_2px_var(--color-forest-700)]";
  const forName = people[forUser]?.name.split(" ")[0] ?? "they";
  return (
    <dialog ref={dialog} onClose={onClose} onCancel={onClose} aria-label={entry ? "Change the diary entry" : "Add to the diary"} className="m-auto max-h-[92dvh] w-[min(620px,94vw)] overflow-visible bg-transparent p-0 backdrop:bg-[rgb(10_33_28/0.45)] backdrop:backdrop-blur-sm">
      <div className="glass stage-scroll grid max-h-[92dvh] gap-4 overflow-y-auto rounded-[28px] p-6 [animation:rise_.35s_var(--ease-soft)_both]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-[26px] leading-tight text-ink">{entry ? "Change the entry" : "Add to the diary"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-paper">
            <IconClose size={18} />
          </button>
        </div>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value.slice(0, 200))} placeholder="What is it? (Board meeting, call the bank…)" aria-label="What is it" className={cn(field, "h-12 text-[16px]")} />
        <div role="radiogroup" aria-label="Kind" className="flex flex-wrap gap-1.5">
          {DIARY_KINDS.map((k) => (
            <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} onClick={() => setKind(k.key)} className={cn("h-9 rounded-xl px-3 text-[13px] font-semibold transition-colors", kind === k.key ? "text-paper" : "glass-inset text-ink hover:bg-paper")} style={kind === k.key ? { background: k.hue } : undefined}>
              {k.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <span className="text-[12px] font-semibold text-ink-3">Whose diary</span>
            <FilterSelect block label="Whose diary" value={forUser} fallback={me} onChange={setForUser} options={everyone.map((p) => ({ value: p.id, label: p.id === me ? `Mine (${p.name})` : p.name, short: p.id === me ? "Mine" : p.name }))} />
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12px] font-semibold text-ink-3">Remind {forUser === me ? "me" : forName}</span>
            <FilterSelect block label="Reminder" value={remind} fallback="none" onChange={setRemind} options={REMIND_CHOICES.map((r) => ({ value: r.minutes === null ? "none" : String(r.minutes), label: r.label }))} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <label className="grid gap-1.5">
            <span className="text-[12px] font-semibold text-ink-3">Day</span>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={field} />
          </label>
          {!allDay && (
            <label className="grid gap-1.5">
              <span className="text-[12px] font-semibold text-ink-3">Starts</span>
              <input type="time" step={300} value={time} onChange={(e) => e.target.value && setTime(e.target.value)} className={cn(field, "font-mono")} />
            </label>
          )}
          {!allDay && (
            <div className="grid gap-1.5">
              <span className="text-[12px] font-semibold text-ink-3">How long</span>
              <FilterSelect block label="How long" value={length} fallback="60" onChange={setLength} options={[{ value: "none", label: "No end" }, { value: "15", label: "15 minutes" }, { value: "30", label: "30 minutes" }, { value: "60", label: "1 hour" }, { value: "90", label: "1½ hours" }, { value: "120", label: "2 hours" }, { value: "240", label: "Half a day" }]} />
            </div>
          )}
        </div>
        <label className="flex items-center gap-2 text-[13.5px] font-medium text-ink-2">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="tick" />
          All day
        </label>
        <input value={location} onChange={(e) => setLocation(e.target.value.slice(0, 300))} placeholder="Where (optional)" aria-label="Where" className={field} />
        <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 4000))} placeholder="Notes (optional): who's coming, what to bring" aria-label="Notes" rows={3} className={cn(field, "h-auto py-2.5 leading-relaxed")} />
        {forUser !== me && (
          <p className="flex items-center gap-2 text-[13px] text-ink-2">
            <Avatar id={forUser} size={20} />
            {forName} sees it in their diary{remind !== "none" ? " and gets the reminder on their phone" : ""}.
          </p>
        )}
        {error && <p className="note-bad rounded-xl px-3 py-2 text-[13px]">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {entry && (
            <button type="button" onClick={() => void remove()} disabled={busy} className="mr-auto h-11 rounded-xl px-4 text-[14px] font-semibold text-breach hover:bg-[#fbe9e6]">
              Delete
            </button>
          )}
          <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-[14px] font-semibold text-ink-2 hover:bg-paper">
            Cancel
          </button>
          <button type="button" onClick={() => void save()} disabled={busy || title.trim().length < 2} className={cn(goCls, "h-11 rounded-xl px-5 text-[14.5px]")} style={goStyle}>
            {busy ? "Saving…" : entry ? "Save" : `Add · ${dayWord(startMs, nowMs)}${allDay ? "" : ` ${clockOf(startMs)}`}`}
          </button>
        </div>
      </div>
    </dialog>
  );
}

