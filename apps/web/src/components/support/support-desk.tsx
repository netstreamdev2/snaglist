"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { IconArrowRight, IconHeadset, IconLink, IconPlus, IconSearch } from "@/components/icons";
import { useLive } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { PriorityMark, SlaChip, StatusChip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import type { Ticket, TicketStatus } from "@/lib/mock-data";
import { PrivateTag } from "@/components/tickets/private-picker";

/* ─────────────────────────────────────────────────────────────
   The support desk: calls logged by operations, most urgent first.
   A bar of stages that filters (new · being worked · waiting on the
   client · waiting on a third party · closed today), and a highlight for
   customers who wrote through their private link and haven't had an
   answer yet. Each call is a full-width row that opens the ticket.
   ───────────────────────────────────────────────────────────── */

export type DeskLink = { opened: number; last: string | null };
export type DeskThread = { fromCustomer: boolean; name: string; body: string; at: string };

type StageKey = "new" | "working" | "client" | "third" | "done";
const STAGES: { key: StageKey; title: string; hint: string; tone: string; statuses: TicketStatus[] }[] = [
  { key: "new", title: "New", hint: "Logged, nobody on it yet", tone: "#5e6a64", statuses: ["new"] },
  { key: "working", title: "Being worked", hint: "Someone is on it", tone: "#1a4f43", statuses: ["in_progress", "en_route", "on_site"] },
  { key: "client", title: "Waiting on client", hint: "Clock keeps running", tone: "#b8873a", statuses: ["waiting"] },
  { key: "third", title: "Third party", hint: "ISP, supplier · clock paused", tone: "#5b6db5", statuses: ["third_party"] },
  { key: "done", title: "Closed today", hint: "Since midnight", tone: "#1f7a4d", statuses: ["done"] },
];
const stageOf = (t: Ticket): StageKey => (t.status === "new" && (t.team?.length || t.assignee) ? "working" : (STAGES.find((s) => s.statuses.includes(t.status))?.key ?? "working"));

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });

export function SupportDesk({ me, readOnly, closedToday, links, threads }: { me: string; readOnly: boolean; closedToday: string[]; links: Record<string, DeskLink>; threads: Record<string, DeskThread> }) {
  const { tickets } = useLive();
  const [mineOnly, setMineOnly] = useState(false);
  const [stage, setStage] = useState<StageKey | "replied" | null>(null);
  const [q, setQ] = useState("");
  const closed = useMemo(() => new Set(closedToday), [closedToday]);

  const desk = useMemo(
    () =>
      tickets
        .filter((t) => t.desk === "support" && (t.status !== "done" || closed.has(t.id)))
        .filter((t) => !mineOnly || (t.team ?? [t.assignee]).includes(me) || t.loggedBy === me)
        .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || Number(Boolean(threads[b.id]?.fromCustomer)) - Number(Boolean(threads[a.id]?.fromCustomer)) || (a.slaMinutesLeft ?? 1e9) - (b.slaMinutesLeft ?? 1e9)),
    [tickets, closed, mineOnly, me, threads],
  );
  // Customers who wrote last and are waiting for an answer.
  const replied = desk.filter((t) => t.status !== "done" && threads[t.id]?.fromCustomer);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = desk
    .filter((t) => (stage === "replied" ? threads[t.id]?.fromCustomer && t.status !== "done" : stage ? stageOf(t) === stage : true))
    .filter((t) => words.every((w) => `${t.code} ${t.title} ${t.client ?? ""} ${t.site ?? ""} ${t.contactInfo?.name ?? ""}`.toLowerCase().includes(w)));
  const open = desk.filter((t) => t.status !== "done");
  const atRisk = open.filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.slaMinutesLeft / t.slaTotal < 0.25).length;

  return (
    <div className="mx-auto grid w-full max-w-[1400px] min-w-0 gap-6">
      <header className="rise flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="print-label flex items-center gap-2 text-ink-3">
            <IconHeadset size={14} /> Support desk
          </p>
          <h1 className="font-display mt-2 text-[40px] leading-none tracking-[-0.02em] text-ink">
            Support <em className="text-forest-700">calls</em>
          </h1>
          <p className="mt-2 max-w-xl text-[14px] text-ink-2">Every call operations logged, most urgent first. Customers can follow theirs, and write to you, through a private link.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-5">
          <div className="flex items-center gap-5 border-b border-sand-300" role="tablist" aria-label="Whose calls">
            {(
              [
                [false, "Everyone's"],
                [true, "Mine"],
              ] as const
            ).map(([v, label]) => (
              <button key={label} type="button" role="tab" aria-selected={mineOnly === v} onClick={() => setMineOnly(v)} className={cn("relative -mb-px pb-2 text-[14px] font-semibold whitespace-nowrap transition-colors", mineOnly === v ? "text-forest-800" : "text-ink-3 hover:text-ink")}>
                {label}
                <span aria-hidden="true" className={cn("absolute inset-x-0 bottom-0 h-[3px] origin-left bg-forest-700 transition-transform duration-300", mineOnly === v ? "scale-x-100" : "scale-x-0")} />
              </button>
            ))}
          </div>
          {!readOnly && (
            <Link href="/tickets/new?desk=support" className="flex h-10 items-center gap-2 bg-forest-700 px-4 text-[14px] font-semibold text-paper transition-colors hover:bg-forest-800">
              <IconPlus size={16} /> Log a call
            </Link>
          )}
        </div>
      </header>

      {/* Stages: counts, and a filter */}
      <section aria-label="Stages" className="card-lift grid min-w-0 grid-cols-2 border border-sand-300 bg-paper sm:grid-cols-3 lg:grid-cols-5">
        {STAGES.map((s, i) => {
          const n = desk.filter((t) => stageOf(t) === s.key).length;
          const on = stage === s.key;
          return (
            <button key={s.key} type="button" aria-pressed={on} onClick={() => setStage(on ? null : s.key)} className={cn("relative min-w-0 border-sand-200 px-4 pt-4 pb-3.5 text-left transition-colors", i > 0 && "lg:border-l", on ? "bg-sand-100" : "hover:bg-sand-50")}>
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ background: s.tone, opacity: stage && !on ? 0.35 : 1 }} />
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[13.5px] font-bold text-ink">{s.title}</span>
                <span className="font-mono text-[24px] leading-none" style={{ color: n ? s.tone : "var(--color-ink-3)" }}>
                  {n}
                </span>
              </span>
              <span className="mt-1 block truncate text-[11.5px] text-ink-3">{s.hint}</span>
              {on && <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-[3px] bg-forest-700" />}
            </button>
          );
        })}
      </section>

      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <label className="flex h-10 min-w-[240px] flex-1 items-center gap-2 border border-sand-300 bg-paper px-3 focus-within:border-forest-700">
          <IconSearch size={16} className="text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search calls: number, words, client, caller" aria-label="Search calls" className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
        </label>
        {replied.length > 0 && (
          <button type="button" aria-pressed={stage === "replied"} onClick={() => setStage(stage === "replied" ? null : "replied")} className={cn("flex h-10 items-center gap-2 border px-3.5 text-[13.5px] font-semibold transition-colors", stage === "replied" ? "border-[#b8873a] bg-[#b8873a] text-paper" : "border-[#b8873a] bg-[#fbf3e6] text-[#7a5520] hover:bg-[#f6e7cf]")}>
            <span aria-hidden="true" className={cn("relative size-2", stage === "replied" ? "bg-paper" : "live-node bg-[#b8873a]")} />
            {replied.length} customer{replied.length === 1 ? "" : "s"} waiting for an answer
          </button>
        )}
        <p className="text-[12.5px] text-ink-3">
          {open.length} open · {atRisk} at risk
        </p>
      </div>

      <section className="grid min-w-0 gap-2" aria-label="Calls">
        {shown.map((t, i) => (
          <CallRow key={t.id} t={t} index={i} link={links[t.id]} thread={threads[t.id]} />
        ))}
        {!shown.length && (
          <p className="border border-dashed border-sand-400 bg-paper px-5 py-10 text-center text-[14px] text-ink-3">
            {words.length ? "No calls match that." : stage === "replied" ? "Every customer has an answer." : stage ? "Nothing at this stage right now." : mineOnly ? "You're not on any support calls." : "No support calls open. Log one when the phone rings."}
          </p>
        )}
      </section>
    </div>
  );
}

function CallRow({ t, index, link, thread }: { t: Ticket; index: number; link?: DeskLink; thread?: DeskThread }) {
  const team = t.team?.length ? t.team : t.assignee ? [t.assignee] : [];
  const waitingAnswer = thread?.fromCustomer && t.status !== "done";
  const tone = t.status === "done" ? "#1f7a4d" : t.slaMinutesLeft !== undefined && t.slaMinutesLeft < 0 ? "var(--color-breach)" : t.slaMinutesLeft !== undefined && t.slaTotal && t.slaMinutesLeft / t.slaTotal < 0.25 ? "var(--color-risk)" : "var(--color-sand-400)";
  return (
    <Link href={`/tickets?ticket=${t.code}`} className={cn("rise group flex min-w-0 items-stretch border bg-paper transition-colors hover:bg-sand-50", waitingAnswer ? "border-[#b8873a]" : "border-sand-300")} style={{ "--i": Math.min(index, 10) } as CSSProperties}>
      <span aria-hidden="true" className="w-1.5 shrink-0" style={{ background: tone }} />
      <div className="grid min-w-0 flex-1 gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-5">
        <div className="min-w-0">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="code-tag text-[12px] font-semibold text-ink">{t.code}</span>
            {t.private && <PrivateTag className="h-5 text-[10.5px]" />}
            <PriorityMark priority={t.priority} level={t.level} />
            <span className="truncate text-[15px] font-semibold text-ink">{t.title}</span>
          </p>
          <p className="mt-1 truncate text-[12.5px] text-ink-3">
            {[t.client, t.site].filter(Boolean).join(" · ") || "No client"}
            {t.contactInfo?.name ? ` · called by ${t.contactInfo.name}` : ""}
            {t.waiting?.on ? ` · waiting on ${t.waiting.on}` : ""}
          </p>
          {thread && (
            <p className={cn("mt-1.5 flex min-w-0 items-baseline gap-1.5 text-[12.5px]", waitingAnswer ? "text-[#7a5520]" : "text-ink-3")}>
              <span className="shrink-0 font-semibold">{thread.fromCustomer ? `${thread.name} wrote` : `${thread.name} answered`} · {hhmm(thread.at)}</span>
              <span className="truncate">“{thread.body}”</span>
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2.5 md:justify-end">
          {link && (
            <span className="flex items-center gap-1 text-[11.5px] font-semibold text-forest-700" title={link.last ? `Last opened ${hhmm(link.last)}` : "Not opened yet"}>
              <IconLink size={13} /> {link.opened ? `Seen ${link.opened}×` : "Link sent"}
            </span>
          )}
          <StatusChip status={t.status} />
          {t.status !== "done" && t.slaMinutesLeft !== undefined && t.slaTotal ? <SlaChip left={t.slaMinutesLeft} total={t.slaTotal} /> : null}
          {team.length ? (
            <span className="flex">
              {team.slice(0, 3).map((id, i) => (
                <span key={id} className="ring-2 ring-paper" style={{ marginLeft: i ? -7 : 0 }}>
                  <Avatar id={id} size={26} />
                </span>
              ))}
            </span>
          ) : (
            <span className="border border-dashed border-sand-500 px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap text-ink-3">Needs someone</span>
          )}
          <IconArrowRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}
