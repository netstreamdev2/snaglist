"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AiMark } from "@/components/brand/ai-mark";
import { IconCheck } from "@/components/icons";
import { PRIORITY_LOOK, PRIORITY_ORDER } from "@/components/tickets/priority-picker";
import { Odometer } from "@/components/ui/odometer";
import { IMPACTS, MATRIX, SINCE, URGENCIES, minutesWords, type Impact, type Level, type Since, type Urgency } from "@/lib/ticket-intake";
import { AI_HUE, ByMark, Chip, Panel, StepHead, type By } from "./bits";
import { burstFrom, shockwave } from "./fx";

/*
 * Step 2: how bad is it? Remedy's way: who's affected (impact) and whether
 * they can work (urgency) set the priority through one matrix, so the same
 * fault always lands on the same priority. Cards with their own little
 * drawings on the left; on the right the matrix throws crosshair beams
 * across its row and column under the pointer and previews that cell, and
 * the priority slams in with a ring while the SLA rolls to its new time.
 * One screen: the cards are compact and sit side by side.
 */

export type PriorityBy = "you" | "matrix" | "guess" | "default";

const ROWS: Impact[] = ["widespread", "site", "several", "one"];
const ROW_SHORT: Record<Impact, string> = { widespread: "Several sites", site: "Whole site", several: "A few", one: "One person" };
const COL_SHORT: Record<Urgency, string> = { request: "Request", workaround: "Coping", degraded: "Slowed", blocked: "Can't work" };

/** Little drawings in our icon grammar (24 grid, square caps, mitred). */
const DRAW: Record<Impact | Urgency, string> = {
  one: "M9 4h6v6H9zM5 20v-5h14v5",
  several: "M3.5 6h4v4h-4zM10 6h4v4h-4zM16.5 6h4v4h-4zM2.5 19v-5h6v5M9 19v-5h6v5M15.5 19v-5h6v5",
  site: "M4 21V5h10v16M14 9h6v12M7.5 9h3M7.5 13h3M7.5 17h3M2.5 21h19",
  widespread: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
  request: "M6 3h9l3 3v15H6zM9 10h6M9 14h6M9 18h3",
  workaround: "M4 19h5V8h9M15 5l3 3-3 3",
  degraded: "M4 17a8 8 0 0 1 16 0M12 17l-4.5-3.5M3 21h18",
  blocked: "M5 5h14v14H5zM8.5 8.5l7 7",
};

function Drawing({ d, size = 24 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function BadStep({
  hue,
  impact,
  impactBy,
  onImpact,
  urgency,
  urgencyBy,
  onUrgency,
  since,
  sinceBy,
  onSince,
  priority,
  priorityBy,
  priorityWhy,
  onPriority,
  slaMinutes,
  theirSla,
  dueText,
}: {
  hue: string;
  impact: Impact | null;
  impactBy: By;
  onImpact: (i: Impact | null, el?: HTMLElement) => void;
  urgency: Urgency | null;
  urgencyBy: By;
  onUrgency: (u: Urgency | null, el?: HTMLElement) => void;
  since: Since | null;
  sinceBy: By;
  onSince: (s: Since | null) => void;
  priority: Level;
  priorityBy: PriorityBy;
  priorityWhy: string;
  onPriority: (l: Level | undefined) => void;
  slaMinutes: number;
  theirSla: boolean;
  dueText: string;
}) {
  const [hover, setHover] = useState<{ r: Impact; c: Urgency } | null>(null);
  const [byHand, setByHand] = useState(priorityBy === "you");
  const result = useRef<HTMLDivElement>(null);
  const tone = PRIORITY_LOOK[priority].tone;
  const cellImpact = impact ?? (urgency ? "one" : null);
  const auto = (by: By) => by === "spotted" || by === "ai";
  const preview = hover ? MATRIX[hover.r][hover.c] : null;

  // A new priority rings out from the result.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    shockwave(result.current, PRIORITY_LOOK[priority].tone, 1.4);
  }, [priority]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <StepHead n={2} of={6} title="How bad is it?" hint="Who's affected and whether they can work decide the priority: the same way every time, whoever logs it." />

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
        <Panel className="stage-scroll @container/opts grid min-h-0 content-start gap-4">
          <Options label="Who's affected" by={impactBy}>
            {IMPACTS.map((x) => (
              <Option key={x.key} on={impact === x.key} auto={impact === x.key && auto(impactBy)} hue={hue} draw={DRAW[x.key]} label={x.label} hint={x.hint} onPick={(el) => onImpact(impact === x.key && impactBy === "you" ? null : x.key, el)} />
            ))}
          </Options>
          <Options label="Can they work" by={urgencyBy}>
            {URGENCIES.map((x) => (
              <Option key={x.key} on={urgency === x.key} auto={urgency === x.key && auto(urgencyBy)} hue={hue} draw={DRAW[x.key]} label={x.label} hint={x.hint} onPick={(el) => onUrgency(urgency === x.key && urgencyBy === "you" ? null : x.key, el)} />
            ))}
          </Options>
          <div className="grid gap-2">
            <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
              Since when <ByMark by={sinceBy} />
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SINCE.map((x) => (
                <Chip key={x.key} on={since === x.key} auto={since === x.key && auto(sinceBy)} hue={hue} onPick={() => onSince(since === x.key && sinceBy === "you" ? null : x.key)}>
                  {x.label}
                </Chip>
              ))}
            </div>
          </div>
        </Panel>

        {/* The matrix, and what it decides */}
        <div className="glass-dark stage-scroll-dark flex min-h-0 flex-col gap-3 rounded-[24px] p-4 text-on-dark">
          <div className="grid grid-cols-[auto_1fr] gap-x-2">
            <div className="grid grid-rows-4 gap-1 text-right" aria-hidden="true">
              {ROWS.map((r) => (
                <span key={r} className={cn("flex items-center justify-end text-[10.5px] leading-tight transition-colors", (hover?.r ?? cellImpact) === r ? "font-semibold text-paper" : "text-on-dark/50")}>
                  {ROW_SHORT[r]}
                </span>
              ))}
            </div>
            <div role="group" aria-label="Tap a cell to set who's affected and whether they can work" className="relative grid grid-cols-4 grid-rows-4 gap-1" onPointerLeave={() => setHover(null)}>
              {hover && (
                <>
                  <span aria-hidden="true" className="pointer-events-none rounded-lg [animation:grow-right_.3s_var(--ease-soft)_both]" style={{ gridRow: ROWS.indexOf(hover.r) + 1, gridColumn: "1 / -1", background: "linear-gradient(90deg, transparent, rgb(255 253 249 / 0.24), transparent)" }} />
                  <span aria-hidden="true" className="pointer-events-none rounded-lg [animation:grow-up_.3s_var(--ease-soft)_both]" style={{ gridColumn: URGENCIES.findIndex((u) => u.key === hover.c) + 1, gridRow: "1 / -1", background: "linear-gradient(180deg, transparent, rgb(255 253 249 / 0.24), transparent)" }} />
                </>
              )}
              {ROWS.map((r, ri) =>
                URGENCIES.map((c, ci) => {
                  const level = MATRIX[r][c.key];
                  const on = cellImpact === r && urgency === c.key;
                  const lit = hover ? hover.r === r || hover.c === c.key : cellImpact === r || urgency === c.key;
                  return (
                    <button
                      key={`${r}-${c.key}`}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${ROW_SHORT[r]}, ${COL_SHORT[c.key]}: ${PRIORITY_LOOK[level].label}`}
                      onPointerEnter={() => setHover({ r, c: c.key })}
                      onFocus={() => setHover({ r, c: c.key })}
                      onBlur={() => setHover(null)}
                      onClick={(e) => {
                        burstFrom(e.currentTarget, PRIORITY_LOOK[level].tone, 12);
                        onImpact(r, e.currentTarget);
                        onUrgency(c.key);
                        onPriority(undefined);
                        setByHand(false);
                      }}
                      className="relative z-[1] h-[clamp(24px,4.2vh,40px)] rounded-lg transition-[background-color,box-shadow,transform] duration-300 hover:scale-110"
                      style={{
                        gridRow: ri + 1,
                        gridColumn: ci + 1,
                        background: on ? PRIORITY_LOOK[level].tone : `color-mix(in oklab, ${PRIORITY_LOOK[level].tone} ${lit ? 55 : 30}%, transparent)`,
                        boxShadow: on ? `0 0 0 2px #0a211c, 0 0 0 4px ${PRIORITY_LOOK[level].tone}, 0 0 24px ${PRIORITY_LOOK[level].tone}` : undefined,
                      }}
                    >
                      {on && <span className="absolute inset-0 grid place-items-center font-mono text-[10px] font-semibold text-paper [animation:pop-in_.4s_var(--ease-soft)_both]">{PRIORITY_LOOK[level].label.slice(0, 3).toUpperCase()}</span>}
                    </button>
                  );
                }),
              )}
            </div>
            <span aria-hidden="true" />
            <div className="mt-1.5 grid grid-cols-4 gap-1" aria-hidden="true">
              {URGENCIES.map((c) => (
                <span key={c.key} className={cn("text-center text-[10.5px] leading-tight transition-colors", (hover?.c ?? urgency) === c.key ? "font-semibold text-paper" : "text-on-dark/50")}>
                  {COL_SHORT[c.key]}
                </span>
              ))}
            </div>
          </div>
          <p className="min-h-4 text-[12px] text-on-dark/65">{preview ? <>That cell is <b className="text-paper">{PRIORITY_LOOK[preview].label}</b>. Tap to use it.</> : "Tap a cell to set both at once."}</p>

          <div ref={result} className="mt-auto rounded-2xl bg-paper/95 p-4 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.9)]">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Priority</p>
                <p key={priority} className="slam font-display text-[clamp(28px,4.4vh,40px)] leading-[0.95] italic" style={{ color: tone }}>
                  {PRIORITY_LOOK[priority].label}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{theirSla ? "Their SLA" : "Fix within"}</p>
                <Odometer value={minutesWords(slaMinutes)} className="font-mono text-[22px] font-semibold text-ink" />
              </div>
            </div>
            <div className="mt-2.5 flex gap-1" aria-hidden="true">
              {PRIORITY_ORDER.map((l, i) => (
                <span key={l} className="h-1.5 flex-1 rounded-full transition-[background-color,box-shadow] duration-500" style={{ background: i <= PRIORITY_ORDER.indexOf(priority) ? PRIORITY_LOOK[l].tone : "rgb(16 36 31 / 0.08)", boxShadow: l === priority ? `0 0 12px ${PRIORITY_LOOK[l].tone}` : undefined, transitionDelay: `${i * 45}ms` }} />
              ))}
            </div>
            <p className="mt-2 text-[12.5px] leading-snug text-ink-3">
              Due <b className="font-semibold text-ink-2">{dueText}</b>. {priorityWhy}
            </p>
            {byHand || priorityBy === "you" ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1 [animation:rise_.3s_var(--ease-soft)_both]" role="radiogroup" aria-label="Priority by hand">
                {PRIORITY_ORDER.slice()
                  .reverse()
                  .map((l) => {
                    const mine = priority === l && priorityBy === "you";
                    return (
                      <button
                        key={l}
                        type="button"
                        role="radio"
                        aria-checked={mine}
                        onClick={(e) => {
                          burstFrom(e.currentTarget, PRIORITY_LOOK[l].tone, 8);
                          onPriority(l);
                        }}
                        className={cn("h-7 rounded-lg px-2 text-[11.5px] font-semibold transition-colors", mine ? "text-paper" : "bg-[rgb(16_36_31/0.05)] text-ink-2 hover:text-ink")}
                        style={mine ? ({ background: PRIORITY_LOOK[l].tone } as CSSProperties) : undefined}
                      >
                        {PRIORITY_LOOK[l].label}
                      </button>
                    );
                  })}
                <button
                  type="button"
                  onClick={() => {
                    onPriority(undefined);
                    setByHand(false);
                  }}
                  className="ml-1 text-[12px] font-semibold text-forest-700 hover:underline"
                >
                  Back to the matrix
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setByHand(true)} className="mt-2 text-[12px] font-semibold text-forest-700 hover:underline">
                Set it by hand
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Options({ label, by, children }: { label: string; by: By; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="grid gap-2">
      <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
        {label} <ByMark by={by} />
      </p>
      <div className="grid grid-cols-1 gap-2 @[26rem]/opts:grid-cols-2 @[66rem]/opts:grid-cols-4">{children}</div>
    </div>
  );
}

function Option({ on, auto, hue, draw, label, hint, onPick }: { on: boolean; auto: boolean; hue: string; draw: string; label: string; hint: string; onPick: (el: HTMLButtonElement) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={(e) => {
        if (!on) burstFrom(e.currentTarget, hue, 10);
        onPick(e.currentTarget);
      }}
      className={cn("group relative flex items-center gap-3 overflow-hidden rounded-2xl p-2.5 pr-8 text-left transition-[box-shadow,background-color,translate] duration-300 hover:-translate-y-0.5", on ? "" : "glass-inset")}
      style={
        on
          ? {
              background: auto ? `color-mix(in oklab, ${hue} 10%, rgb(255 253 249 / 0.92))` : `linear-gradient(160deg, color-mix(in oklab, ${hue} 18%, rgb(255 253 249)), color-mix(in oklab, ${hue} 8%, rgb(255 253 249)))`,
              boxShadow: `inset 0 0 0 ${auto ? 1.5 : 2}px color-mix(in oklab, ${auto ? AI_HUE : hue} ${auto ? 50 : 90}%, transparent), 0 12px 26px -16px ${auto ? AI_HUE : hue}`,
            }
          : undefined
      }
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110" style={{ background: on ? hue : `color-mix(in oklab, ${hue} 12%, transparent)`, color: on ? "#fffdf9" : hue }}>
        <Drawing d={draw} size={21} />
      </span>
      <span className="min-w-0">
        <span className="block text-[13.5px] leading-tight font-semibold text-ink">{label}</span>
        <span className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-ink-3">{hint}</span>
      </span>
      {on && (
        <span className="absolute top-1/2 right-2.5 -translate-y-1/2 [animation:pop-in_.35s_var(--ease-soft)_both]" style={{ color: auto ? AI_HUE : hue }}>
          {auto ? <AiMark size={16} node={AI_HUE} /> : <IconCheck size={17} strokeWidth={2.4} />}
        </span>
      )}
      <span className="shine" aria-hidden="true" />
    </button>
  );
}