"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { logTicket } from "@/app/actions/tickets";
import { ClientPicker, NO_WHERE, whereLabel, type Where } from "@/components/clients/client-picker";
import { primaryContact, type ClientRecord } from "@/lib/client-types";
import { compressImage, useRecorder, VoicePlayer, type Recording } from "@/components/chat/media";
import { IconAlert, IconArrowRight, IconCamera, IconCheck, IconClose, IconHardHat, IconHeadset, IconSearch, IconShield, IconSliders, IconTerminal, IconTicket, IconTimer, type IconProps } from "@/components/icons";
import { useLive, usePeople } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { Thermo } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { kitFor, KITS, type Kit } from "@/lib/kits";
import type { Level } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import { PRIORITY_LOOK, PriorityPicker } from "./priority-picker";
import { TitleWithSuggestions } from "./title-suggest";
import { guessPriority, ticketWords, type PastTicket, type TicketSuggestion } from "@/lib/ticket-suggest";


type Desk = "support" | "field" | "dev";
const DESKS: { key: Desk; label: string; hint: string; color: string; icon: (p: IconProps) => ReactNode }[] = [
  { key: "support", label: "Support", hint: "A customer called in", color: "#0d7a57", icon: IconHeadset },
  { key: "field", label: "Field", hint: "Someone needs to go on site", color: "#b8873a", icon: IconHardHat },
  { key: "dev", label: "Dev", hint: "A bug in our software", color: "#5b6db5", icon: IconTerminal },
];
const CATEGORY_LOOK: Record<string, { icon: (p: IconProps) => ReactNode; kit: Kit }> = {
  "Change Management": { icon: IconSliders, kit: KITS[6]! },
  "Follow up": { icon: IconTimer, kit: KITS[8]! },
  Incident: { icon: IconAlert, kit: KITS[5]! },
  Installation: { icon: IconHardHat, kit: KITS[2]! },
  "Preventative Maintenance": { icon: IconShield, kit: KITS[7]! },
  Problem: { icon: IconSearch, kit: KITS[1]! },
};
const lookFor = (name: string) => CATEGORY_LOOK[name] ?? { icon: IconTicket, kit: kitFor(`category:${name}`) };
// Whose job a desk usually is, by job title (for "Suggested").
const FITS: Record<Desk, RegExp> = { support: /support|service desk|help ?desk/i, field: /technician|field/i, dev: /develop|programmer/i };
const DEFAULT_SLA: Record<Level, number> = { immediate: 60, urgent: 240, high: 480, medium: 1440, low: 4320 };
const human = (m: number) => (m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `${m / 60} h` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const dueWords = (m: number) => new Date(Date.now() + m * 60000).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", hour: "2-digit", minute: "2-digit" });
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

function Step({ n, title, hint, children }: { n: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rise grid content-start gap-4" aria-labelledby={`step-${n}`}>
      <header className="flex items-baseline gap-3 border-b border-sand-300 pb-2.5">
        <span className="font-mono text-[12px] text-forest-700">{n}</span>
        <h2 id={`step-${n}`} className="font-display text-[22px] leading-none text-ink">
          {title}
        </h2>
        {hint && <span className="ml-auto hidden text-[12.5px] text-ink-3 sm:block">{hint}</span>}
      </header>
      {children}
    </section>
  );
}

type Photo = { id: string; file: File; preview: string };

export function NewTicketForm({ me, orgId, isAdmin, categories, sla, clients: records, startClient, startDesk }: { me: string; orgId: string; isAdmin: boolean; categories: string[]; sla: Partial<Record<Level, number>>; clients: ClientRecord[]; startClient?: string; startDesk?: Desk }) {
  const router = useRouter();
  const people = usePeople();
  const { tickets } = useLive();
  const [desk, setDesk] = useState<Desk | null>(startDesk ?? null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [priority, setPriority] = useState<Level>("medium");
  const [where, setWhere] = useState<Where>(() => {
    const c = records.find((x) => x.id === startClient && !x.archived);
    if (!c) return NO_WHERE;
    return { ...NO_WHERE, clientId: c.id, siteId: c.sites.length === 1 ? c.sites[0]!.id : null, contactId: primaryContact(c)?.id ?? null };
  });
  const client = whereLabel(where, records);
  const clientName = records.find((x) => x.id === where.clientId)?.name ?? (where.newClient.trim() || null);
  const [team, setTeam] = useState<string[]>([]);
  const [lead, setLead] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [voice, setVoice] = useState<(Recording & { url: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRecorder((r) => setVoice({ ...r, url: URL.createObjectURL(r.blob) }));

  // The client's contract can set its own SLA times.
  const clientSla = records.find((c) => c.id === where.clientId)?.terms?.slaMinutes[priority];
  const minutes = clientSla ?? sla[priority] ?? DEFAULT_SLA[priority];
  const staff = useMemo(() => Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id)), [people]);
  const load = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tickets) if (t.status !== "done" && !t.closedAt) for (const id of t.team?.length ? t.team : [t.assignee]) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [tickets]);
  const suggested = useMemo(() => {
    if (!desk) return null;
    const fit = staff.filter((p) => FITS[desk].test(p.role));
    return (fit.length ? fit : staff).reduce<string | null>((best, p) => (!best || (load.get(p.id) ?? 0) < (load.get(best) ?? 0) ? p.id : best), null);
  }, [desk, staff, load]);
  const rows = staff
    .filter((p) => !q || `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested) || (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.name.localeCompare(b.name));

  const toggle = (id: string) => {
    const next = team.includes(id) ? team.filter((x) => x !== id) : team.length >= 12 ? team : [...team, id];
    setTeam(next);
    setLead((l) => (l && next.includes(l) ? l : (next[0] ?? null)));
  };
  const addPhotos = (files: File[]) => {
    const ok = files.filter((f) => PHOTO_TYPES.includes(f.type)).slice(0, 6 - photos.length);
    if (files.length > ok.length) setError("Photos only (JPEG, PNG, WebP), up to 6.");
    setPhotos((p) => [...p, ...ok.map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }))]);
  };

  // Smart suggestions: the workspace's earlier tickets, so repeat issues are logged the same way.
  const past = useMemo<PastTicket[]>(
    () =>
      tickets
        .filter((t) => t.number)
        .map((t) => ({ number: t.number!, title: t.title, desk: t.desk, priority: t.level ?? "medium", category: t.category ?? null, client: t.client ?? null, clientId: t.clientId ?? null, open: t.status !== "done" && !t.closedAt })),
    [tickets],
  );
  const [applied, setApplied] = useState<{ s: TicketSuggestion; before: { title: string; desk: Desk | null; category: string | null; priority: Level } } | null>(null);
  // The priority follows the category and the words in the title until someone picks one by hand.
  const [touched, setTouched] = useState(false);
  const [autoWhy, setAutoWhy] = useState<string | null>(null);
  const follow = (nextTitle: string, nextCategory: string | null) => {
    if (touched) return;
    const g = guessPriority(past, { title: nextTitle, category: nextCategory });
    if (g && g.level !== priority) {
      setPriority(g.level);
      setAutoWhy(g.why);
    }
  };
  const typeTitle = (v: string) => {
    setTitle(v);
    follow(v, category);
  };
  const pickCategory = (c: string | null) => {
    setCategory(c);
    follow(title, c);
  };
  const pickPriority = (l: Level) => {
    setPriority(l);
    setTouched(true);
    setAutoWhy(null);
  };
  const usePast = (s: TicketSuggestion) => {
    setApplied({ s, before: { title, desk, category, priority } });
    setTitle(s.title);
    setDesk(s.desk);
    if (s.category && categories.includes(s.category)) setCategory(s.category);
    if (s.priority in DEFAULT_SLA && !touched) {
      setPriority(s.priority as Level);
      setAutoWhy(`like the ${s.count} earlier “${s.title}” ${s.count === 1 ? "ticket" : "tickets"}`);
    }
  };
  const undoPast = () => {
    if (!applied) return;
    setTitle(applied.before.title);
    setDesk(applied.before.desk);
    setCategory(applied.before.category);
    setPriority(applied.before.priority);
    setApplied(null);
  };
  const appliedShows = applied && ticketWords(title).join(" ") === applied.s.key;

  const ready = Boolean(desk && title.trim().length >= 3);

  const submit = () =>
    start(async () => {
      setError(null);
      setStage("Logging the ticket…");
      const r = await logTicket({ desk, title, details, category, priority, where, team, lead });
      if (!r.ok) {
        setStage(null);
        return setError(r.error);
      }
      // Photos and the voice note go into the ticket's private folder, then onto the ticket.
      const sb = createClient();
      const files: { kind: "photo" | "voice"; blob: Blob; type: string; ext: string; ms?: number }[] = [];
      for (const p of photos) {
        const f = await compressImage(p.file);
        files.push({ kind: "photo", blob: f, type: f.type, ext: f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg" });
      }
      if (voice) files.push({ kind: "voice", blob: voice.blob, type: voice.mime, ext: voice.mime.includes("mp4") ? "m4a" : "webm", ms: voice.ms });
      let failed = 0;
      for (const [i, f] of files.entries()) {
        setStage(`Adding ${f.kind === "photo" ? "photos" : "the voice note"} (${i + 1} of ${files.length})…`);
        const path = `${orgId}/${r.id}/${crypto.randomUUID()}.${f.ext}`;
        const up = await sb.storage.from("ticket-files").upload(path, f.blob, { contentType: f.type.split(";")[0], upsert: false });
        if (up.error) {
          failed++;
          continue;
        }
        const { error: rowError } = await sb.from("ticket_attachments").insert({ org_id: orgId, ticket_id: r.id, kind: f.kind, path, duration_ms: f.ms ?? null });
        if (rowError) failed++;
      }
      const note = [r.warning, failed ? `${failed} file${failed === 1 ? "" : "s"} didn't upload; add them from the ticket.` : null].filter(Boolean).join(" ");
      router.push(`/tickets?ticket=SNG-${r.number}${note ? `&note=${encodeURIComponent(note.slice(0, 200))}` : ""}`);
    });

  const d = DESKS.find((x) => x.key === desk);
  return (
    <div className="grid gap-10">
      <Step n="01" title="Which desk" hint="Who handles it">
        <div role="radiogroup" aria-label="Desk" className="grid gap-2 sm:grid-cols-3">
          {DESKS.map((x) => {
            const on = desk === x.key;
            const Icon = x.icon;
            return (
              <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => setDesk(x.key)} className={cn("flex items-center gap-4 border p-4 text-left transition-colors", on ? "text-paper" : "border-sand-300 bg-paper hover:bg-sand-50")} style={on ? { background: x.color, borderColor: x.color } : undefined}>
                <span className="grid size-11 shrink-0 place-items-center" style={{ background: on ? "rgb(255 255 255 / 0.16)" : x.color, color: "#fffdf9" }}>
                  <Icon size={22} />
                </span>
                <span>
                  <span className="block text-[17px] font-bold tracking-wide uppercase">{x.label}</span>
                  <span className={cn("block text-[12.5px]", on ? "text-paper/80" : "text-ink-3")}>{x.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Step>

      <Step n="02" title="What's wrong" hint="Short and specific: people scan the title">
        <TitleWithSuggestions value={title} onChange={typeTitle} past={past} clientId={where.clientId} clientName={clientName} picked={appliedShows ? applied.s.key : null} onPick={usePast} />
        {appliedShows && (
          <p className="-mt-1 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-3 [animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both]">
            <IconCheck size={14} className="text-forest-700" />
            Set like the {applied.s.count} earlier {applied.s.count === 1 ? "ticket" : "tickets"}: {DESKS.find((d) => d.key === applied.s.desk)?.label}
            {applied.s.category ? ` · ${applied.s.category}` : ""} · {PRIORITY_LOOK[applied.s.priority as Level]?.label ?? applied.s.priority}. Change anything below.
            <button type="button" onClick={undoPast} className="font-semibold text-forest-700 underline decoration-forest-700/30 underline-offset-2 hover:text-forest-800">
              Undo
            </button>
          </p>
        )}
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={4000} rows={4} placeholder="What the customer said, what you've tried, anything the technician needs to know" aria-label="Details" className="resize-y border border-sand-300 bg-paper px-4 py-3 text-[14.5px] leading-relaxed text-ink outline-none focus:border-forest-700" />
      </Step>

      <div className="grid gap-10 lg:grid-cols-2">
        <Step n="03" title="Category">
          <div role="radiogroup" aria-label="Category" className="grid grid-cols-2 gap-1.5">
            {categories.map((c) => {
              const on = category === c;
              const { icon: Icon, kit } = lookFor(c);
              return (
                <button key={c} type="button" role="radio" aria-checked={on} onClick={() => pickCategory(on ? null : c)} className={cn("flex min-h-[52px] items-stretch overflow-hidden border text-left transition-colors", !on && "border-sand-300 bg-paper hover:bg-sand-50")} style={on ? { background: kit.bg, borderColor: kit.bg } : undefined}>
                  <span className="grid w-11 shrink-0 place-items-center" style={{ background: on ? kit.away : kit.bg, color: kit.fg }}>
                    <Icon size={18} />
                  </span>
                  <span className="flex items-center px-3 text-[13.5px] leading-tight font-semibold" style={{ color: on ? kit.fg : "var(--color-ink)" }}>
                    {c}
                  </span>
                </button>
              );
            })}
          </div>
        </Step>

        <Step n="04" title="How hot" hint="Sets the SLA clock">
          <PriorityPicker value={priority} onChange={pickPriority} />
          {autoWhy && !touched && (
            <p key={priority + autoWhy} className="flex items-start gap-2 text-[12.5px] text-ink-3 [animation:rise_.28s_cubic-bezier(0.22,0.8,0.24,1)_both]">
              <span aria-hidden="true" className="mt-[3px] size-2.5 shrink-0 [animation:pop-in_.4s_cubic-bezier(0.22,0.8,0.24,1)_both]" style={{ background: PRIORITY_LOOK[priority].tone }} />
              <span>
                Set to <b style={{ color: PRIORITY_LOOK[priority].tone }}>{PRIORITY_LOOK[priority].label}</b> for you: {autoWhy}. Pick another any time.
              </span>
            </p>
          )}
          <div className="flex items-center bg-forest-950 text-paper" style={{ borderTop: `3px solid ${PRIORITY_LOOK[priority].tone}` }}>
            <div className="flex-1 px-5 py-3.5">
              <p className="font-display text-[26px] leading-none italic">{PRIORITY_LOOK[priority].label}</p>
              <p className="mt-1.5 font-mono text-[11.5px] text-sand-300">due {dueWords(minutes)}</p>
            </div>
            <div className="border-l border-forest-800 px-5 py-3.5 text-right">
              <p className="print-label text-sand-400">{clientSla ? "Their SLA" : "SLA"}</p>
              <p className="font-mono text-[24px] leading-tight">{human(minutes)}</p>
            </div>
          </div>
        </Step>
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        <Step n="05" title="Who it's for" hint="Optional">
          <ClientPicker isAdmin={isAdmin} records={records} value={where} onChange={setWhere} />
        </Step>

        <Step n="07" title="Photos and a voice note" hint="Optional">
          <div className="flex flex-wrap items-center gap-2">
            {photos.map((p) => (
              <span key={p.id} className="relative size-20 overflow-hidden border border-sand-300">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                <img src={p.preview} alt="" className="size-full object-cover" />
                <button type="button" onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))} aria-label="Remove photo" className="absolute top-1 right-1 grid size-5 place-items-center bg-forest-950/80 text-paper">
                  <IconClose size={11} />
                </button>
              </span>
            ))}
            {photos.length < 6 && (
              <button type="button" onClick={() => fileInput.current?.click()} className="grid size-20 place-items-center border border-dashed border-sand-500 bg-sand-50 text-ink-3 hover:border-forest-700 hover:text-forest-700">
                <span className="grid place-items-center gap-1 text-[11.5px] font-semibold">
                  <IconCamera size={20} /> Photo
                </span>
              </button>
            )}
            <input ref={fileInput} type="file" accept={PHOTO_TYPES.join(",")} multiple hidden onChange={(e) => (addPhotos([...(e.target.files ?? [])]), (e.target.value = ""))} />
          </div>
          {voice ? (
            <div className="flex items-center gap-2">
              <VoicePlayer url={voice.url} file={{ kind: "audio", path: voice.url, duration_ms: voice.ms }} />
              <button type="button" onClick={() => setVoice(null)} aria-label="Remove voice note" className="grid size-9 place-items-center border border-sand-300 text-ink-3 hover:text-breach">
                <IconClose size={14} />
              </button>
            </div>
          ) : recorder.state === "recording" ? (
            <div className="flex items-center gap-3 border border-breach bg-[#fbe9e6] px-3 py-2">
              <span className="size-2.5 animate-pulse bg-breach motion-reduce:animate-none" />
              <span className="font-mono text-[13px] text-breach">
                {Math.floor(recorder.ms / 60000)}:{String(Math.floor((recorder.ms % 60000) / 1000)).padStart(2, "0")}
              </span>
              <span className="flex-1 text-[12.5px] text-ink-3">Recording · up to 3:00</span>
              <button type="button" onClick={recorder.cancel} className="h-8 border border-sand-300 bg-paper px-3 text-[12.5px] font-semibold">
                Cancel
              </button>
              <button type="button" onClick={recorder.stop} className="h-8 bg-forest-700 px-3 text-[12.5px] font-semibold text-paper">
                Done
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => void recorder.start()} className="flex h-11 items-center gap-2.5 self-start border border-sand-300 bg-paper px-4 text-[13.5px] font-semibold text-ink hover:border-forest-700">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true">
                <path d="M9 3.5h6v9.5H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7" />
              </svg>
              Record a voice note
              {recorder.state === "denied" && <span className="text-[12px] font-normal text-breach">· the browser blocked the microphone</span>}
            </button>
          )}
        </Step>
      </div>

      <Step n="06" title="Who's on it" hint={isAdmin ? "Tick everyone the job needs; the first is the lead" : "Admins assign others"}>
        {isAdmin ? (
          <div className="grid gap-2">
            <label className="flex h-11 items-center border border-forest-700 bg-paper">
              <IconSearch size={16} className="mx-3 text-forest-700" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${staff.length} people by name or title`} className="h-full flex-1 bg-transparent text-[14px] outline-none" />
            </label>
            <div className="grid max-h-[340px] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((p) => {
                const on = team.includes(p.id);
                const n = load.get(p.id) ?? 0;
                const loadTone = n >= 4 ? "#b3261e" : n >= 3 ? "#b45309" : "#1f7a4d";
                return (
                  <div key={p.id} className={cn("flex items-center gap-3 border p-2.5 transition-colors", on ? "border-2 border-forest-700 bg-forest-50" : p.id === suggested ? "border-forest-700/40 bg-paper" : "border-sand-300 bg-paper")}>
                    <button type="button" onClick={() => toggle(p.id)} role="checkbox" aria-checked={on} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <Avatar id={p.id} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[14px] font-semibold text-ink">{p.id === me ? `${p.name} (you)` : p.name}</span>
                          {p.id === suggested && <span className="shrink-0 bg-forest-700 px-1 py-px font-mono text-[8.5px] tracking-wider text-paper">SUGGESTED</span>}
                        </span>
                        <span className="flex items-center gap-2 text-[12px] text-ink-3">
                          <span className="truncate">{p.role || "No title"}</span>
                          <span className="flex shrink-0 items-center gap-[2px]" title={`${n} open`}>
                            {[0, 1, 2, 3, 4].map((i) => (
                              <span key={i} className="size-[7px] border" style={{ background: i < n ? loadTone : "transparent", borderColor: i < n ? loadTone : "var(--color-sand-400)" }} />
                            ))}
                            <span className="ml-1 font-mono text-[9.5px]" style={{ color: loadTone }}>
                              {n ? `${n} OPEN` : "FREE"}
                            </span>
                          </span>
                        </span>
                      </span>
                      <span className={cn("grid size-6 shrink-0 place-items-center border-2", on ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-400")}>{on && <IconCheck size={14} strokeWidth={2.6} />}</span>
                    </button>
                    {on && team.length > 1 && (
                      <button type="button" onClick={() => setLead(p.id)} className={cn("shrink-0 px-1.5 py-1 font-mono text-[9px] tracking-wider", lead === p.id ? "bg-forest-950 text-paper" : "border border-sand-300 text-ink-3 hover:text-ink")}>
                        {lead === p.id ? "LEAD" : "MAKE LEAD"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
            {[
              { on: team.includes(me), label: "I'll take it", hint: "You're on it and its SLA is yours", pick: () => (setTeam([me]), setLead(me)) },
              { on: !team.length, label: "Leave it for an admin", hint: "An admin sees it at once and assigns it", pick: () => (setTeam([]), setLead(null)) },
            ].map((o) => (
              <button key={o.label} type="button" role="radio" aria-checked={o.on} onClick={o.pick} className={cn("border p-4 text-left transition-colors", o.on ? "border-2 border-forest-700 bg-forest-50" : "border-sand-300 bg-paper hover:bg-sand-50")}>
                <span className="block text-[15px] font-semibold text-ink">{o.label}</span>
                <span className="block text-[12.5px] text-ink-3">{o.hint}</span>
              </button>
            ))}
          </div>
        )}
      </Step>

      {/* The summary, always in reach */}
      <div className="sticky bottom-0 z-20 -mx-5 border-t border-sand-300 bg-paper/95 shadow-[0_-12px_30px_-20px_rgba(10,33,28,0.35)] backdrop-blur sm:-mx-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3 sm:px-8">
          <span className="grid size-11 shrink-0 place-items-center text-paper" style={{ background: d?.color ?? "var(--color-sand-400)" }}>
            {d ? <d.icon size={20} /> : <IconTicket size={20} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">{title.trim() || "New ticket"}</p>
            <p className="flex items-center gap-2 truncate text-[12.5px] text-ink-3">
              <Thermo level={priority} size={13} />
              {PRIORITY_LOOK[priority].label} · due {dueWords(minutes)}
              {category ? ` · ${category}` : ""}
              {client ? ` · ${client}` : ""}
            </p>
          </div>
          {team.length > 0 && (
            <span className="flex">
              {team.slice(0, 4).map((id, i) => (
                <span key={id} className="ring-2 ring-paper" style={{ marginLeft: i ? -7 : 0 }}>
                  <Avatar id={id} size={28} />
                </span>
              ))}
            </span>
          )}
          {error && (
            <p role="alert" className="toast-in w-full border-l-[3px] border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] text-breach sm:order-last">
              {error}
            </p>
          )}
          <Link href="/tickets" className="flex h-12 items-center px-3 text-[14px] font-semibold text-ink-2 hover:text-ink">
            Cancel
          </Link>
          <button type="button" disabled={!ready || pending} onClick={submit} className="flex h-12 min-w-44 items-center justify-center gap-2 bg-forest-700 px-6 text-[15px] font-semibold text-paper transition-colors hover:bg-forest-800 disabled:opacity-45">
            {pending ? (stage ?? "Saving…") : !desk ? "Choose a desk" : title.trim().length < 3 ? "Add a title" : "Log ticket"}
            {!pending && ready && <IconArrowRight size={17} />}
          </button>
        </div>
      </div>
    </div>
  );
}
