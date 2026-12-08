"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useReducedMotion } from "@/lib/motion";
import { SNAG_AI } from "@/lib/ai-types";
import { AiMark } from "@/components/brand/ai-mark";
import { GlassIcon, HUE } from "@/components/dashboard/glass";
import { IconAlert, IconClose, IconEye, IconPlus, IconRoute, IconTimer, type IconProps } from "@/components/icons";
import { HEADINGS, minutesWords, type Writeup } from "@/lib/ticket-intake";
import { AI_HUE, AiTag, BlurWords, ByMark, GoButton, Panel, StepHead, type By } from "./bits";
import { useDecode } from "./fx";

/*
 * Step 4: the write-up, what the people who fix things find hardest to
 * write. Snag AI drafts it the moment you arrive (from the notes, the picks,
 * the client's records and how the same fault was fixed before): a violet
 * light passes down the panel while its nodes circle, then the title
 * decodes itself and each part arrives word by word out of a blur. Then
 * every part is yours to edit. Rewrite, shorter, fuller and undo are one
 * tap. Without Snag AI the same four parts are there to fill in by hand.
 * One screen: the parts sit in a two-by-two grid, each scrolling inside
 * only if it's long.
 */

type Part = "wrong" | "happening" | "doing" | "howLong";
const PARTS: { key: Part; hue: string; icon: (p: IconProps) => ReactNode; placeholder: string }[] = [
  { key: "wrong", hue: HUE.brick, icon: IconAlert, placeholder: "The fault as reported: who reported it and what they see" },
  { key: "happening", hue: HUE.harbour, icon: IconEye, placeholder: "Who's affected, since when, how bad, anything already tried" },
  { key: "doing", hue: HUE.teal, icon: IconRoute, placeholder: "A step to fix it" },
  { key: "howLong", hue: HUE.ochre, icon: IconTimer, placeholder: "How long it should take, against the SLA" },
];
const REVEAL_MS = 3400;

const same = (a: Writeup | null, b: Writeup, k: Part) => (a ? (k === "doing" ? a.doing.join("\n") === b.doing.join("\n") : a[k] === b[k]) : false);
export const blankWriteup = (w: Writeup) => !w.wrong.trim() && !w.happening.trim() && !w.doing.some((s) => s.trim()) && !w.howLong.trim();

export function WriteupStep({
  title,
  titleBy,
  onTitle,
  writeup,
  aiWriteup,
  onWriteup,
  writing,
  error,
  aiOff,
  canWrite,
  onWrite,
  canUndo,
  onUndo,
  revealKey,
  estimateMin,
  slaMinutes,
  stale,
}: {
  title: string;
  titleBy: By;
  onTitle: (v: string) => void;
  writeup: Writeup;
  aiWriteup: Writeup | null;
  onWriteup: (w: Writeup) => void;
  writing: boolean;
  error: string | null;
  aiOff: boolean;
  canWrite: boolean;
  onWrite: (style: "normal" | "shorter" | "fuller") => void;
  canUndo: boolean;
  onUndo: () => void;
  revealKey: number;
  estimateMin: number | null;
  slaMinutes: number;
  stale: string | null;
}) {
  const reduced = useReducedMotion();
  const [manual, setManual] = useState(false);
  // A new version from Snag AI arrives word by word, then turns editable.
  const [seen, setSeen] = useState(revealKey);
  const [revealing, setRevealing] = useState(false);
  if (seen !== revealKey) {
    setSeen(revealKey);
    setRevealing(revealKey > 0 && !reduced);
  }
  useEffect(() => {
    if (!revealing) return;
    const t = window.setTimeout(() => setRevealing(false), REVEAL_MS);
    return () => window.clearTimeout(t);
  }, [revealing, revealKey]);

  const showParts = !blankWriteup(writeup) || manual || aiOff;
  const set = (k: Part, v: string) => onWriteup({ ...writeup, [k]: v });
  const setStep = (i: number, v: string) => onWriteup({ ...writeup, doing: writeup.doing.map((s, j) => (j === i ? v : s)) });
  const steps = writeup.doing.length ? writeup.doing : [""];
  // When each part starts arriving (seconds), so they come in one after another.
  const wordsIn = (s: string) => s.split(/\s+/).filter(Boolean).length * 0.024;
  const at = { wrong: 0.75, happening: 0.75 + wordsIn(writeup.wrong) + 0.15 };
  const doingAt = at.happening + wordsIn(writeup.happening) + 0.15;
  const longAt = doingAt + writeup.doing.length * 0.22 + 0.2;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <StepHead
        n={4}
        of={6}
        title="The write-up"
        hint="A clear title, then what's wrong, what's happening, what we're doing about it and how long it'll take."
        aside={aiWriteup && !writing ? <span className="flex items-center gap-1.5 text-[13px] font-medium text-[#c9c3ff]"><AiMark size={15} node={SNAG_AI.node} /> Written by Snag AI</span> : undefined}
      />

      {/* The title */}
      <Panel className={cn("relative shrink-0 overflow-hidden px-5 pt-3 pb-3.5 sm:px-6 sm:pt-3 sm:pb-3.5", titleBy === "ai" && "ai-filled")}>
        <div className="flex items-center gap-2">
          <label htmlFor="ticket-title" className="text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
            Title
          </label>
          <ByMark by={titleBy} why={titleBy === "ai" ? "Snag AI's title: change anything" : titleBy === "spotted" ? "From your first sentence" : undefined} />
          <span className={cn("ml-auto font-mono text-[10.5px]", title.length > 130 ? "text-breach" : "text-ink-3/70")}>{title.length}/140</span>
        </div>
        {revealing && titleBy === "ai" ? (
          <DecodeTitle text={title} />
        ) : (
          <input
            id="ticket-title"
            value={title}
            onChange={(e) => onTitle(e.target.value)}
            readOnly={writing}
            maxLength={140}
            placeholder="The thing, the fault, and where"
            className="font-display mt-0.5 w-full bg-transparent text-[clamp(20px,3.2vh,28px)] leading-snug text-ink outline-none placeholder:text-ink-3/50"
          />
        )}
        {writing && <span className="scanline" aria-hidden="true" />}
      </Panel>

      <div className="min-h-0 flex-1" onClick={() => revealing && setRevealing(false)}>
        {writing ? (
          <Writing />
        ) : showParts ? (
          <ol className="grid h-full min-h-0 gap-3 md:grid-cols-2 md:grid-rows-2">
            {PARTS.map((p, i) => {
              const fromAi = same(aiWriteup, writeup, p.key);
              const text = p.key === "doing" ? "" : writeup[p.key];
              const start = p.key === "wrong" ? at.wrong : p.key === "happening" ? at.happening : p.key === "doing" ? doingAt : longAt;
              return (
                <li key={p.key} className={cn("glass flex min-h-[150px] flex-col rounded-[22px] p-4 md:min-h-0", revealing && fromAi && "[animation:rise_.5s_var(--ease-soft)_both]")} style={revealing && fromAi ? ({ animationDelay: `${Math.max(0, start - 0.25)}s` } as CSSProperties) : ({ "--i": i } as CSSProperties)}>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <GlassIcon hue={p.hue} size={34}>
                      <p.icon size={16} />
                    </GlassIcon>
                    <p className="min-w-0 flex-1 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">{HEADINGS[p.key]}</p>
                    {aiWriteup && (fromAi ? <AiTag className="tracking-normal normal-case">Snag AI</AiTag> : !blankWriteup(aiWriteup) && <span className="text-[11px] font-medium text-ink-3">Edited</span>)}
                  </div>
                  <div className="stage-scroll -mr-2 mt-2 min-h-0 flex-1 pr-2">
                    {revealing && fromAi ? (
                      p.key === "doing" ? (
                        <ol className="grid gap-1.5">
                          {writeup.doing.map((s, j) => (
                            <li key={j} className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-ink">
                              <StepNo n={j + 1} hue={p.hue} delay={start + j * 0.22} pop />
                              <BlurWords text={s} delay={start + j * 0.22 + 0.08} />
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-[14.5px] leading-relaxed text-ink">
                          <BlurWords text={text} delay={start} />
                        </p>
                      )
                    ) : p.key === "doing" ? (
                      <ol className="grid gap-0.5">
                        {steps.map((s, j) => (
                          <li key={j} className="group flex items-start gap-2.5">
                            <StepNo n={j + 1} hue={p.hue} />
                            <AutoText
                              value={s}
                              onChange={(v) => setStep(j, v)}
                              onEnter={() => writeup.doing.length < 8 && onWriteup({ ...writeup, doing: [...steps.slice(0, j + 1), "", ...steps.slice(j + 1)] })}
                              placeholder={j === 0 ? "First step, starting with a verb: Check, Replace, Call…" : p.placeholder}
                              label={`Step ${j + 1}`}
                              maxLength={300}
                            />
                            {steps.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onWriteup({ ...writeup, doing: steps.filter((_, k) => k !== j) })}
                                aria-label={`Remove step ${j + 1}`}
                                className="mt-1.5 grid size-6 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-[rgb(16_36_31/0.06)] hover:text-breach"
                              >
                                <IconClose size={12} />
                              </button>
                            )}
                          </li>
                        ))}
                        {steps.length < 8 && (
                          <li>
                            <button type="button" onClick={() => onWriteup({ ...writeup, doing: [...steps, ""] })} className="ml-8 flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-semibold text-ink-3 hover:bg-[rgb(16_36_31/0.05)] hover:text-ink">
                              <IconPlus size={13} /> Add a step
                            </button>
                          </li>
                        )}
                      </ol>
                    ) : (
                      <AutoText value={text} onChange={(v) => set(p.key, v)} placeholder={p.placeholder} label={HEADINGS[p.key]} maxLength={p.key === "happening" ? 1200 : 800} />
                    )}
                    {p.key === "howLong" && <Estimate minutes={estimateMin} sla={slaMinutes} delay={revealing ? longAt + 0.3 : 0} />}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <Invite canWrite={canWrite} onWrite={() => onWrite("normal")} onManual={() => setManual(true)} />
        )}
      </div>

      {error && (
        <p role="alert" className="flex shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-[rgb(179_38_30/0.2)] px-4 py-2.5 text-[13.5px] text-[#ffd9d4] shadow-[inset_0_0_0_1px_rgb(255_160_150/0.3)]">
          {error}
          {canWrite && !aiOff && (
            <button type="button" onClick={() => onWrite("normal")} className="font-semibold text-paper underline underline-offset-2">
              Try again
            </button>
          )}
        </p>
      )}

      {stale && !writing && aiWriteup && (
        <div className="glass-dark flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-2 text-[13.5px] text-on-dark [animation:rise_.35s_var(--ease-soft)_both]">
          <AiMark size={16} node={SNAG_AI.node} />
          <span>{stale} since this was written.</span>
          <button type="button" onClick={() => onWrite("normal")} className="ml-auto h-8 rounded-lg px-3 text-[13px] font-semibold text-forest-950" style={{ background: SNAG_AI.node }}>
            Update the write-up
          </button>
        </div>
      )}

      {showParts && !aiOff && !writing && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Tool disabled={!canWrite} onClick={() => onWrite("normal")} primary={!aiWriteup}>
            <AiMark size={15} node={SNAG_AI.node} />
            {aiWriteup ? "Rewrite" : "Write it up"}
          </Tool>
          {aiWriteup && (
            <>
              <Tool disabled={!canWrite} onClick={() => onWrite("shorter")}>
                Shorter
              </Tool>
              <Tool disabled={!canWrite} onClick={() => onWrite("fuller")}>
                Fuller
              </Tool>
            </>
          )}
          {canUndo && <Tool onClick={onUndo}>Undo</Tool>}
          <span className="ml-auto text-[12.5px] text-on-dark/55">{aiWriteup ? "Snag AI writes only what it was told. Check it before you log it." : "Snag AI keeps what you've written and fills in the rest."}</span>
        </div>
      )}
    </div>
  );
}

/* ── Pieces ── */

function DecodeTitle({ text }: { text: string }) {
  const shown = useDecode(text, true, 900);
  return <p className="font-display mt-1 min-h-[40px] text-[clamp(22px,2.6vw,30px)] leading-snug text-ink">{shown}</p>;
}

/** Snag AI's face, big, with its three nodes circling it. */
function Orb({ size = 76, busy }: { size?: number; busy?: boolean }) {
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size + 28, height: size + 28 }}>
      {busy && (
        <span className="orbit absolute inset-0" aria-hidden="true">
          {[0, 120, 240].map((deg) => (
            <span key={deg} className="absolute top-1/2 left-1/2 size-2.5 rounded-[3px]" style={{ background: SNAG_AI.node, boxShadow: `0 0 12px ${SNAG_AI.node}`, transform: `rotate(${deg}deg) translateY(-${size / 2 + 10}px) translate(-50%, -50%)` }} />
          ))}
        </span>
      )}
      <span className="grid place-items-center rounded-[26px] shadow-[inset_0_-3px_0_rgb(0_0_0/0.2),0_20px_50px_-16px_rgb(75_63_209/0.95)]" style={{ width: size, height: size, background: `linear-gradient(160deg, #6a5fe0, ${SNAG_AI.bg})`, color: SNAG_AI.fg }}>
        <AiMark size={Math.round(size * 0.55)} thinking={busy} node={SNAG_AI.node} />
      </span>
    </span>
  );
}

function Invite({ canWrite, onWrite, onManual }: { canWrite: boolean; onWrite: () => void; onManual: () => void }) {
  return (
    <div className="glass-dark relative flex h-full flex-col justify-center overflow-hidden rounded-[24px] p-7 text-on-dark">
      <span aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full opacity-60 blur-3xl" style={{ background: AI_HUE }} />
      <div className="relative flex flex-wrap items-center gap-6">
        <Orb size={70} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[26px] leading-tight text-paper">Let Snag AI write it up</p>
          <p className="mt-1.5 max-w-[56ch] text-[14px] leading-relaxed text-on-dark/70">From your notes, your picks and the client&rsquo;s records: a clear title, what&rsquo;s wrong, what&rsquo;s happening, the steps to fix it and how long it&rsquo;ll take. You check it, then log it.</p>
        </div>
      </div>
      <div className="relative mt-6 flex flex-wrap items-center gap-4">
        <GoButton hue={AI_HUE} disabled={!canWrite} onClick={onWrite}>
          Write it up
        </GoButton>
        {!canWrite && <span className="text-[13px] text-on-dark/60">Tell it what&rsquo;s wrong first, in step 1.</span>}
        <button type="button" onClick={onManual} className="ml-auto text-[13px] font-semibold text-on-dark/60 hover:text-paper">
          I&rsquo;ll write it myself
        </button>
      </div>
    </div>
  );
}

const WORKING = ["Reading your notes…", "Checking the client's records…", "Looking at how it was fixed before…", "Working out the steps…", "Holding it up against the SLA…", "Nearly there…"];

/** Snag AI at work: its orb with circling nodes, a light passing down, and what it's doing in words. */
function Writing() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((x) => Math.min(WORKING.length - 1, x + 1)), 1400);
    return () => window.clearInterval(t);
  }, []);
  const line = useDecode(WORKING[i]!, true, 450);
  return (
    <div aria-live="polite" aria-busy="true" className="glass-dark relative flex h-full flex-col justify-center overflow-hidden rounded-[24px] p-7 text-on-dark">
      <span className="scanline" aria-hidden="true" />
      <div className="relative flex flex-wrap items-center gap-6">
        <Orb size={70} busy />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold tracking-[0.18em] text-[#c6f36b] uppercase">Snag AI is writing</p>
          <p className="font-display mt-1.5 text-[24px] leading-tight text-paper">{line}</p>
        </div>
      </div>
      <div className="relative mt-6 grid gap-4 [@media(max-height:760px)]:hidden">
        {[0.92, 0.7, 0.84, 0.5].map((w, k) => (
          <div key={k} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-3.5">
            <span className="ai-skeleton size-11 rounded-[14px] opacity-80" style={{ animationDelay: `${k * 120}ms` }} />
            <span className="grid gap-1.5">
              <span className="ai-skeleton h-2.5 w-24 opacity-80" style={{ animationDelay: `${k * 120}ms` }} />
              <span className="ai-skeleton h-3.5 opacity-80" style={{ width: `${w * 100}%`, animationDelay: `${k * 120 + 60}ms` }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StepNo({ n, hue, delay = 0, pop }: { n: number; hue: string; delay?: number; pop?: boolean }) {
  return (
    <span className={cn("mt-[3px] grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] font-semibold", pop && "[animation:pop-in_.4s_var(--ease-soft)_both]")} style={{ background: `color-mix(in oklab, ${hue} 14%, transparent)`, color: hue, animationDelay: pop ? `${delay}s` : undefined }}>
      {n}
    </span>
  );
}

/** A textarea that grows with what's in it and reads like text until you click into it. */
function AutoText({ value, onChange, onEnter, placeholder, label, maxLength }: { value: string; onChange: (v: string) => void; onEnter?: () => void; placeholder: string; label: string; maxLength: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      maxLength={maxLength}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => onChange(onEnter ? e.target.value.replace(/\n/g, " ") : e.target.value)}
      onKeyDown={(e) => {
        if (onEnter && e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onEnter();
        }
      }}
      className="-mx-1.5 mt-0.5 block w-full resize-none overflow-hidden rounded-lg bg-transparent px-1.5 py-1 text-[15.5px] leading-relaxed text-ink outline-none transition-[background-color,box-shadow] placeholder:text-ink-3/55 hover:bg-[rgb(255_253_249/0.6)] focus:bg-paper/85 focus:shadow-[0_0_0_1px_rgb(16_36_31/0.1)]"
    />
  );
}

/** Snag AI's estimate against the SLA, as a race: fits, tight, or over. */
function Estimate({ minutes, sla, delay }: { minutes: number | null; sla: number; delay: number }) {
  if (!minutes) return null;
  const share = minutes / sla;
  const tone = share > 1 ? "#b3261e" : share > 0.75 ? "#b45309" : "#1f7a4d";
  const words = share > 1 ? "Longer than the SLA" : share > 0.75 ? "Tight against the SLA" : "Fits inside the SLA";
  return (
    <div className="mt-3 max-w-md">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-[rgb(16_36_31/0.08)]">
        <span className="absolute inset-y-0 left-0 origin-left rounded-full [animation:grow-right_1.1s_var(--ease-soft)_both]" style={{ width: `${Math.min(100, share * 100)}%`, background: `linear-gradient(90deg, color-mix(in oklab, ${tone} 60%, white), ${tone})`, boxShadow: `0 0 14px ${tone}`, animationDelay: `${delay}s` }} />
      </div>
      <p className="mt-1.5 flex justify-between gap-3 font-mono text-[11px] text-ink-3">
        <span style={{ color: tone }}>
          About {minutesWords(minutes)} · {words}
        </span>
        <span>SLA {minutesWords(sla)}</span>
      </p>
    </div>
  );
}

function Tool({ children, onClick, disabled, primary }: { children: ReactNode; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn("flex h-10 items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold transition-[background-color,translate] hover:-translate-y-0.5 disabled:opacity-40", primary ? "text-paper" : "text-paper hover:bg-paper/15")}
      style={primary ? { background: AI_HUE, boxShadow: "0 12px 26px -12px rgb(75 63 209 / 0.9)" } : { background: "rgb(255 253 249 / 0.1)", boxShadow: "inset 0 0 0 1px rgb(255 253 249 / 0.14)" }}
    >
      {children}
    </button>
  );
}
