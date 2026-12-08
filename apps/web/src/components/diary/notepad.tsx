"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import { clockOf, dayWord, deleteNote, loadNotes, noteHeading, saveNote, sameDay, type Note } from "@/lib/diary";
import { useLive } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/primitives";
import { FilterSelect } from "@/components/ui/filter-select";
import { goCls, goStyle } from "@/components/clients/glass-bits";
import { IconPin, IconPlus, IconSearch, IconTasks } from "@/components/icons";

/*
 * The notepad on the console (2026-12-08), one of the PA tools; the
 * phone's app/notes.tsx is its twin. An admin's own notes, private to them
 * (nobody else reads them, not even other admins): a list on the left
 * (search, pinned first), the open note on the right. A note can be about
 * someone, and "Make it a task" puts it on your task list. Glass.
 */

type Draft = { id?: string; title: string; body: string; aboutUser: string | null; pinned: boolean; clientId: string | null; ticketId: string | null };
const blank: Draft = { title: "", body: "", aboutUser: null, pinned: false, clientId: null, ticketId: null };
const draftOf = (n: Note): Draft => ({ id: n.id, title: n.title ?? "", body: n.body, aboutUser: n.aboutUser, pinned: n.pinned, clientId: n.clientId, ticketId: n.ticketId });

export function Notepad({ orgId, me }: { orgId: string; me: string }) {
  const { people, nowMs } = useLive();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [version, setVersion] = useState(0);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void loadNotes(createClient(), orgId).then((n) => alive && setNotes(n));
    return () => {
      alive = false;
    };
  }, [orgId, version]);

  const words = q.trim().toLowerCase();
  const shown = useMemo(() => (notes ?? []).filter((n) => !words || `${n.title ?? ""} ${n.body} ${n.aboutUser ? (people[n.aboutUser]?.name ?? "") : ""}`.toLowerCase().includes(words)), [notes, words, people]);
  const saved = draft.id ? notes?.find((n) => n.id === draft.id) : undefined;
  const dirty = saved ? JSON.stringify(draftOf(saved)) !== JSON.stringify(draft) : Boolean(draft.title.trim() || draft.body.trim());
  const empty = !draft.title.trim() && !draft.body.trim();
  const stamp = (ms: number) => (sameDay(ms, nowMs) ? clockOf(ms) : dayWord(ms, nowMs));
  const others = Object.values(people)
    .filter((p) => p.id !== me && /^[0-9a-f-]{36}$/.test(p.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const r = await saveNote(createClient(), orgId, { title: draft.title || null, body: draft.body, aboutUser: draft.aboutUser, clientId: draft.clientId, ticketId: draft.ticketId, pinned: draft.pinned }, draft.id);
    setBusy(false);
    if ("error" in r) return setMsg({ ok: false, text: r.error });
    setDraft((d) => ({ ...d, id: r.id }));
    setMsg({ ok: true, text: "Saved." });
    setVersion((v) => v + 1);
  };
  const toTask = async () => {
    setBusy(true);
    const { error } = await createClient()
      .from("tasks")
      .insert({ org_id: orgId, owner: me, title: noteHeading(draft).slice(0, 200), notes: draft.body.trim().slice(0, 2000) || null });
    setBusy(false);
    setMsg(error ? { ok: false, text: "That didn't save. Try again." } : { ok: true, text: "It's on your task list." });
  };
  const remove = async () => {
    if (!draft.id) return setDraft(blank);
    setBusy(true);
    const err = await deleteNote(createClient(), draft.id);
    setBusy(false);
    if (err) return setMsg({ ok: false, text: err });
    setDraft(blank);
    setVersion((v) => v + 1);
  };

  return (
    <div className="mx-auto grid max-w-[1480px] gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.18em] text-ink-3 uppercase [animation:rise_.5s_var(--ease-soft)_both]">Notes · only you see them</p>
          <h1 className="font-display mt-1 text-[clamp(32px,3.6vw,46px)] leading-[1.04] font-[420] tracking-[-0.02em] text-ink [animation:rise_.55s_var(--ease-soft)_both]">
            Your <span className="display-italic text-forest-700">notepad.</span>
          </h1>
        </div>
        <button type="button" onClick={() => (setDraft(blank), setMsg(null))} className={cn(goCls, "h-11 rounded-2xl px-5 text-[14.5px]")} style={goStyle}>
          <IconPlus size={17} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
          New note
          <span className="shine" aria-hidden="true" />
        </button>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section aria-label="Your notes" className="glass grid gap-2 rounded-[24px] p-3">
          <label className="glass-inset flex h-10 items-center gap-2 rounded-xl px-3 focus-within:shadow-[0_0_0_2px_var(--color-forest-700)]">
            <IconSearch size={15} className="shrink-0 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes" aria-label="Search your notes" className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none" />
          </label>
          {notes === null ? (
            <div className="glass-inset h-16 rounded-2xl motion-safe:animate-pulse" />
          ) : shown.length === 0 ? (
            <p className="px-2 py-6 text-center text-[13.5px] text-ink-3">{words ? "Nothing matches." : "A blank page. What the CEO asked for, who to call back, what was said: only you can read your notes."}</p>
          ) : (
            <ul className="stage-scroll grid max-h-[calc(100dvh-280px)] gap-1.5 overflow-y-auto p-0.5">
              {shown.map((n, i) => (
                <li key={n.id} className="[animation:rise_.35s_var(--ease-soft)_both]" style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
                  <button type="button" onClick={() => (setDraft(draftOf(n)), setMsg(null))} aria-current={draft.id === n.id ? "true" : undefined} className={cn("grid w-full gap-1 rounded-2xl px-3 py-2.5 text-left transition-colors", draft.id === n.id ? "bg-paper shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]" : "hover:bg-paper/70")}>
                    <span className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 text-[14px] leading-snug font-semibold text-ink">{noteHeading(n)}</span>
                      {n.pinned && <IconPin size={14} className="mt-0.5 shrink-0 text-forest-700" aria-label="Pinned" />}
                    </span>
                    {n.title && n.body.trim() && <span className="line-clamp-2 text-[12.5px] leading-snug text-ink-3">{n.body.trim()}</span>}
                    <span className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                      <span className="font-mono">{stamp(n.updatedAtMs)}</span>
                      {n.aboutUser && (
                        <span className="flex items-center gap-1">
                          <Avatar id={n.aboutUser} size={14} />
                          About {people[n.aboutUser]?.name.split(" ")[0] ?? "someone"}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section key={draft.id ?? "new"} aria-label={draft.id ? "Your note" : "New note"} className="glass grid gap-3 rounded-[24px] p-5 [animation:rise_.35s_var(--ease-soft)_both]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-semibold tracking-wide text-ink-3 uppercase">{draft.id ? (saved ? `Changed ${stamp(saved.updatedAtMs)}` : "Your note") : "New note"}</p>
            <button type="button" role="switch" aria-checked={draft.pinned} onClick={() => setDraft((d) => ({ ...d, pinned: !d.pinned }))} className={cn("flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold transition-colors", draft.pinned ? "bg-forest-50 text-forest-700" : "text-ink-3 hover:bg-paper")}>
              <IconPin size={14} />
              {draft.pinned ? "Pinned" : "Pin to the top"}
            </button>
          </div>
          <input value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value.slice(0, 200) }))} placeholder="Heading (optional)" aria-label="Heading" className="font-display bg-transparent text-[28px] leading-tight text-ink outline-none placeholder:text-ink-3/60" />
          <textarea
            autoFocus={!draft.id}
            value={draft.body}
            onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value.slice(0, 20000) }))}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                e.preventDefault();
                if (!empty && !busy) void save();
              }
            }}
            placeholder="Write it down…"
            aria-label="Note"
            rows={14}
            className="glass-inset min-h-[320px] w-full resize-y rounded-2xl px-4 py-3 text-[15px] leading-relaxed text-ink outline-none focus:shadow-[0_0_0_2px_var(--color-forest-700)]"
          />
          {others.length > 0 && (
            <div className="grid max-w-sm gap-1.5">
              <span className="text-[12px] font-semibold text-ink-3">About someone (optional)</span>
              <FilterSelect block label="About someone" value={draft.aboutUser ?? "none"} fallback="none" onChange={(v) => setDraft((d) => ({ ...d, aboutUser: v === "none" ? null : v }))} options={[{ value: "none", label: "Nobody" }, ...others.map((p) => ({ value: p.id, label: p.name }))]} />
            </div>
          )}
          {msg && <p className={cn("rounded-xl px-3 py-2 text-[13px]", msg.ok ? "bg-forest-50 text-forest-800" : "note-bad")}>{msg.text}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void save()} disabled={busy || empty || !dirty} className={cn(goCls, "h-11 rounded-xl px-5 text-[14.5px]")} style={goStyle}>
              {busy ? "Saving…" : dirty ? "Save" : "Saved"}
            </button>
            <button type="button" onClick={() => void toTask()} disabled={busy || empty} className="glass-inset flex h-11 items-center gap-2 rounded-xl px-4 text-[14px] font-semibold text-forest-700 transition-colors hover:bg-paper disabled:opacity-50">
              <IconTasks size={16} />
              Make it a task
            </button>
            <span className="text-[12px] text-ink-3">Ctrl+S saves</span>
            {(draft.id || !empty) && (
              <button type="button" onClick={() => void remove()} disabled={busy} className="ml-auto h-11 rounded-xl px-4 text-[14px] font-semibold text-breach hover:bg-[#fbe9e6]">
                {draft.id ? "Delete" : "Discard"}
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
