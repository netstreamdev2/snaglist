"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { PRIORITY_LOOK } from "@/components/tickets/priority-picker";
import { Avatar } from "@/components/ui/avatar";
import { Odometer } from "@/components/ui/odometer";
import { monogramOf } from "@/lib/client-types";
import { kitFor } from "@/lib/kits";
import { minutesWords, type Desk, type Level } from "@/lib/ticket-intake";
import { AI_HUE, type By } from "./bits";
import { DESK_LOOK } from "./desks";
import { useDecode, useLean } from "./fx";

/*
 * The ticket being built, on the stage's right: a glass card that leans
 * toward the pointer with a holographic sheen and an edge whose colours turn
 * as it moves. Every value lands in its own slot (the ids are what labels
 * fly to): the title decodes itself when Snag AI writes it, the priority
 * slams in, the SLA rolls like an odometer, the team pops in. Clarity, the
 * thing vague tickets lack, sits at the bottom as a ring.
 */

export type LiveCardProps = {
  desk: Desk;
  title: string;
  titleBy: By;
  tags: string[];
  client: { id: string | null; name: string } | null;
  place: string | null;
  caller: string | null;
  priority: Level;
  slaMinutes: number;
  theirSla: boolean;
  dueText: string;
  category: string | null;
  team: string[];
  score: number;
  big?: boolean;
};

export function clarityWord(score: number) {
  return score >= 90 ? "Crystal clear" : score >= 70 ? "Clear" : score >= 40 ? "Getting there" : score > 0 ? "Still vague" : "Not started";
}
export function clarityTone(score: number) {
  return score >= 90 ? "#1a4f43" : score >= 70 ? "#0f6e6e" : score >= 40 ? "#b7791f" : "#b4461f";
}

export function LiveCard({ desk, title, titleBy, tags, client, place, caller, priority, slaMinutes, theirSla, dueText, category, team, score, big }: LiveCardProps) {
  const look = DESK_LOOK[desk];
  const lean = useLean(9);
  const shown = useDecode(title, titleBy === "ai");
  const p = PRIORITY_LOOK[priority];
  const tone = clarityTone(score);
  const kit = client ? kitFor(client.id ?? client.name) : null;
  return (
    <div
      ref={lean}
      className={cn("holo glass relative shrink-0 overflow-hidden rounded-[24px] transition-[padding] duration-500", big ? "p-5" : "p-4")}
      style={{ "--hue": look.hue } as CSSProperties}
      aria-label="The ticket as it will be logged"
    >
      <span className="holo-edge" aria-hidden="true" />
      {/* A wash of the desk's colour across the top */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24" style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${look.hue} 16%, transparent), transparent)` }} />

      <div className="relative flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]" style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${look.hue} 72%, white), ${look.hue})` }}>
          <look.icon size={18} />
        </span>
        <span className="min-w-0">
          <span className="block font-mono text-[12px] font-semibold tracking-wide text-ink-2">
            SNG-
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="inline-block animate-pulse motion-reduce:animate-none" style={{ animationDelay: `${i * 150}ms` }}>
                ·
              </span>
            ))}
          </span>
          <span className="block text-[11.5px] text-ink-3">{look.label} desk</span>
        </span>
        <span id="live-priority" className="ml-auto">
          <span key={priority} className="slam inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-paper" style={{ background: p.tone, boxShadow: `0 8px 20px -8px ${p.tone}` }}>
            <span className="size-1.5 rounded-full bg-paper/80" aria-hidden="true" />
            {p.label}
          </span>
        </span>
      </div>

      <div id="live-title" className="relative mt-3 min-h-[44px]">
        {title ? (
          <p className={cn("font-display line-clamp-3 leading-snug text-ink", big ? "text-[clamp(18px,2.8vh,24px)]" : "text-[clamp(16px,2.3vh,20px)]")}>
            {shown}
            {titleBy === "ai" && <span className="ml-2 inline-block size-2 translate-y-[-3px] rounded-[3px]" style={{ background: AI_HUE }} title="Written by Snag AI" />}
          </p>
        ) : (
          <div className="grid gap-2 pt-1" aria-label="No title yet">
            <span className="ai-skeleton h-3.5 w-11/12 opacity-60" />
            <span className="ai-skeleton h-3.5 w-7/12 opacity-60" />
          </div>
        )}
      </div>

      <div id="live-tags" className="relative mt-2 flex min-h-6 flex-wrap gap-1 [@media(max-height:740px)]:hidden">
        {tags.slice(0, 5).map((t) => (
          <span key={t} className="land rounded-lg px-2 py-0.5 text-[11.5px] font-medium" style={{ background: `color-mix(in oklab, ${look.hue} 12%, transparent)`, color: `color-mix(in oklab, ${look.hue} 80%, black)` }}>
            {t}
          </span>
        ))}
      </div>

      <div className="relative mt-3 grid gap-2.5 border-t border-[rgb(16_36_31/0.08)] pt-3">
        <div id="live-client" className="flex min-h-10 items-center gap-3">
          {client && kit ? (
            <span key={client.id ?? client.name} className="land flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[30%] font-display text-[15px] font-semibold" style={{ background: kit.bg, color: kit.fg }}>
                {monogramOf(client.name)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold text-ink">{client.name}</span>
                <span className="block truncate text-[12px] text-ink-3">{[place, caller && `${caller} called`].filter(Boolean).join(" · ") || "No site yet"}</span>
              </span>
            </span>
          ) : (
            <span className="text-[13px] text-ink-3">No client yet</span>
          )}
        </div>

        <div id="live-sla" className="flex items-end justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{theirSla ? "Their SLA" : "Fix within"}</span>
            <Odometer value={minutesWords(slaMinutes)} className={cn("font-mono font-semibold text-ink", big ? "text-[24px]" : "text-[20px]")} />
          </span>
          <span className="text-right text-[12px] text-ink-3">
            due
            <span className="block font-mono text-[13px] text-ink-2">{dueText}</span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span id="live-category" className="min-w-0">
            {category ? (
              <span key={category} className="land inline-block truncate rounded-lg bg-[rgb(16_36_31/0.06)] px-2 py-0.5 text-[12px] font-medium text-ink-2">
                {category}
              </span>
            ) : (
              <span className="text-[12px] text-ink-3">No category yet</span>
            )}
          </span>
          <span id="live-team" className="flex min-h-7 items-center">
            {team.length ? (
              team.slice(0, 5).map((id, i) => (
                <span key={id} className="land rounded-[30%] ring-2 ring-paper" style={{ marginLeft: i ? -8 : 0, animationDelay: `${i * 60}ms` }}>
                  <Avatar id={id} size={28} />
                </span>
              ))
            ) : (
              <span className="text-[12px] text-ink-3">Not assigned</span>
            )}
          </span>
        </div>
      </div>

      <div id="live-clarity" className="relative mt-3 flex items-center gap-3 rounded-2xl bg-[rgb(16_36_31/0.04)] p-2.5">
        <span className="relative grid size-12 shrink-0 place-items-center">
          <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90" aria-hidden="true">
            <circle cx="24" cy="24" r="19" fill="none" stroke="rgb(16 36 31 / 0.09)" strokeWidth="5" />
            <circle cx="24" cy="24" r="19" fill="none" stroke={tone} strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - score / 100} className="transition-[stroke-dashoffset,stroke] duration-700 ease-[var(--ease-soft)]" />
          </svg>
          <Odometer value={String(score)} className="absolute font-mono text-[12.5px] font-semibold text-ink" />
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Clarity</span>
          <span key={clarityWord(score)} className="font-display block text-[17px] leading-tight [animation:rise_.35s_var(--ease-soft)_both]" style={{ color: tone }}>
            {clarityWord(score)}
          </span>
        </span>
      </div>
    </div>
  );
}
