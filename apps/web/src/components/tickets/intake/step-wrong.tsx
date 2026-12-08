"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/motion";
import { AiMark } from "@/components/brand/ai-mark";
import { SNAG_AI } from "@/lib/ai-types";
import type { Desk, Mark, MarkKind } from "@/lib/ticket-intake";
import { AI_HUE, Chip, Panel, StepHead, type By } from "./bits";
import { DESK_LOOK } from "./desks";
import { burstFrom, shockwave } from "./fx";
import { useDictation, type AiStatus } from "./use-ticket-ai";

/*
 * Step 1: what's wrong? The smart recorder (after Remedy's), made ours: type
 * it the way the customer said it, or tap the mic and say it (the words
 * type themselves in). Everything that's understood is marked under the
 * words as you type: the client, what's wrong, how bad, since when, each in
 * its own colour. Beside it, the picks fill themselves in; tap one off if
 * it's wrong. One screen: the notes fill the height and scroll inside.
 * (What was seen before, and a desk that fits better, Snag AI says.)
 */

export type Pick = { key: string; label: string; group: string; on: boolean; by: By };
export type MarkColors = Record<MarkKind, { line: string; tint: string; name: string }>;

const PLACEHOLDER: Record<Desk, string> = {
  support: "Thandi at Marula Hotel can't log in to Outlook since this morning. Says her password expired; the rest of the office is fine.",
  field: "Marula Hotel reception has no internet since 8am. The router lights are red and the whole front office can't work.",
  dev: "The mileage PDF shows the wrong month for some drivers. Started after Tuesday's release.",
};

export function WrongStep({ desk, notes, onNotes, marks, colors, status, picks, onToggle }: { desk: Desk; notes: string; onNotes: (v: string) => void; marks: Mark[]; colors: MarkColors; status: AiStatus; picks: Pick[]; onToggle: (key: string, el: HTMLButtonElement) => void }) {
  const hue = DESK_LOOK[desk].hue;
  const kinds = [...new Set(marks.map((m) => m.kind))];
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <StepHead n={1} of={6} title="What's wrong?" hint="Type it the way the customer said it, or tap the mic and say it. Snag AI marks what it understands as you go." />
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        <NotesField desk={desk} hue={hue} value={notes} onChange={onNotes} marks={marks} colors={colors} status={status} />
        <Panel className="flex min-h-0 flex-col gap-3 self-start lg:max-h-full">
          <p className="flex shrink-0 flex-wrap items-center gap-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
            Or tap what&rsquo;s wrong
            {picks.some((p) => p.on && p.by !== "you") && (
              <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-px text-[10.5px] tracking-normal normal-case" style={{ background: "rgb(75 63 209 / 0.1)", color: AI_HUE }}>
                <AiMark size={11} node={AI_HUE} /> filled in for you
              </span>
            )}
          </p>
          <div className="stage-scroll -mr-2 min-h-0 flex-1 pr-2">
            <div className="flex flex-wrap gap-1.5">
              {picks.map((p) => (
                <Chip key={p.key} on={p.on} auto={p.by === "spotted" || p.by === "ai"} hue={hue} onPick={(el) => onToggle(p.key, el)} title={`${p.group} › ${p.label}`}>
                  {p.label}
                </Chip>
              ))}
            </div>
          </div>
          {kinds.length > 0 && (
            <div className="shrink-0 border-t border-[rgb(16_36_31/0.07)] pt-3" aria-live="polite">
              <p className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide uppercase" style={{ color: AI_HUE }}>
                <AiMark size={12} node={AI_HUE} /> Understood
              </p>
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-ink-2">
                {kinds.map((k) => (
                  <span key={k} className="flex items-center gap-1.5 [animation:rise_.35s_var(--ease-soft)_both]">
                    <span className="h-2.5 w-3.5 rounded-[3px]" style={{ background: colors[k].line }} aria-hidden="true" />
                    {colors[k].name}
                  </span>
                ))}
              </p>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

/**
 * The notes: a textarea over a mirror of its own text, where what was
 * understood is drawn as marks (the textarea's own letters sit on top, so
 * the caret and selection are the browser's). It fills the height it's
 * given and scrolls inside (the mirror scrolls with it), glows in the desk's
 * colour while you type, and has the mic in its corner.
 */
function NotesField({ desk, hue, value, onChange, marks, colors, status }: { desk: Desk; hue: string; value: string; onChange: (v: string) => void; marks: Mark[]; colors: MarkColors; status: AiStatus }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [typing, setTyping] = useState(false);
  const quiet = useRef<number | undefined>(undefined);
  const [alt, setAlt] = useState<{ said: string; english: string; language: string } | null>(null);

  useEffect(() => {
    area.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(quiet.current);
  }, []);
  // Keep the marks under the words when the text scrolls (or grows past the box).
  useEffect(() => {
    if (mirror.current && area.current) mirror.current.scrollTop = area.current.scrollTop;
  });

  // What's heard types itself into the notes.
  const typeIn = (text: string) => {
    const base = value.trim() ? `${value.trimEnd()} ` : "";
    if (prefersReducedMotion()) return onChange(base + text);
    const step = Math.max(1, Math.ceil(text.length / 45));
    let i = 0;
    const tick = () => {
      i = Math.min(text.length, i + step);
      onChange(base + text.slice(0, i));
      if (i < text.length) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const speech = useDictation(({ text, english, language }) => {
    typeIn(text);
    setAlt(english && language && !/^en/i.test(language) ? { said: text, english, language } : null);
    shockwave(shell.current, hue, 1.1);
  });
  const recording = speech.state === "recording";
  const seconds = Math.floor(speech.ms / 1000);

  // The marks, keyed by what they say (not where), so a mark doesn't redraw when text before it changes.
  const seenKeys = new Map<string, number>();
  const parts: ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.from > at) parts.push(value.slice(at, m.from));
    const word = value.slice(m.from, m.to);
    const base = `${m.kind}:${word.toLowerCase()}`;
    const n = seenKeys.get(base) ?? 0;
    seenKeys.set(base, n + 1);
    parts.push(
      <mark key={`${base}:${n}`} data-hl={m.kind} data-label={m.label} style={{ "--c": colors[m.kind].tint, "--line": colors[m.kind].line } as CSSProperties}>
        {word}
      </mark>,
    );
    at = m.to;
  }
  parts.push(`${value.slice(at)}​`);

  const metrics = "px-5 pt-4 pb-20 text-[clamp(16px,2.1vh,19px)] leading-[1.65] sm:px-6";
  return (
    <div className="flex min-h-[260px] flex-col gap-2 lg:min-h-0">
      <div
        ref={shell}
        className="relative min-h-0 flex-1 overflow-hidden rounded-[24px] bg-paper/90 transition-shadow duration-500"
        style={{
          boxShadow: typing
            ? `0 0 0 2px ${hue}, 0 0 70px -10px ${hue}, 0 30px 60px -30px rgb(0 0 0 / 0.5)`
            : focused
              ? `0 0 0 2px ${hue}, 0 30px 60px -30px rgb(0 0 0 / 0.5)`
              : "0 0 0 1px rgb(255 253 249 / 0.5), 0 30px 60px -30px rgb(0 0 0 / 0.5)",
        }}
      >
        <div ref={mirror} aria-hidden="true" className={cn("notes-mirror pointer-events-none absolute inset-0 overflow-hidden break-words whitespace-pre-wrap text-transparent", metrics)}>
          {parts}
        </div>
        <textarea
          ref={area}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (alt) setAlt(null);
            setTyping(true);
            window.clearTimeout(quiet.current);
            quiet.current = window.setTimeout(() => setTyping(false), 700);
          }}
          onScroll={(e) => {
            if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={3000}
          placeholder={PLACEHOLDER[desk]}
          aria-label="What's wrong, in your own words"
          spellCheck
          className={cn("no-scrollbar absolute inset-0 block h-full w-full resize-none overflow-y-auto bg-transparent text-ink outline-none placeholder:text-ink-3/55", metrics)}
          style={{ caretColor: hue }}
        />

        {/* The corner: the mic, what Snag AI is doing, how much is written */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-2.5 bg-gradient-to-t from-paper via-paper/90 to-transparent px-3 pt-6 pb-3">
          {recording ? (
            <>
              <button type="button" onClick={speech.stop} className="pointer-events-auto relative grid size-11 shrink-0 place-items-center rounded-full text-paper" style={{ background: "#b3261e", boxShadow: `0 0 0 ${4 + speech.level * 14}px rgb(179 38 30 / 0.18), 0 0 0 ${10 + speech.level * 26}px rgb(179 38 30 / 0.08)` }} aria-label="Done speaking">
                <span className="size-3.5 rounded-[3px] bg-paper" />
              </button>
              <span className="flex h-7 items-center gap-[3px]" aria-hidden="true">
                {Array.from({ length: 18 }, (_, i) => (
                  <span key={i} className="w-[3px] rounded-full transition-[height] duration-100" style={{ height: `${Math.max(3, speech.level * 26 * (0.45 + Math.abs(Math.sin(i * 1.7 + seconds)) * 0.55))}px`, background: hue }} />
                ))}
              </span>
              <span className="font-mono text-[12.5px] text-breach">
                {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} / 1:00
              </span>
              <span className="hidden flex-1 text-[12.5px] text-ink-3 xl:block">Listening. Say what&rsquo;s wrong, where, and since when.</span>
              <button type="button" onClick={speech.cancel} className="pointer-events-auto ml-auto h-8 rounded-lg px-3 text-[12.5px] font-semibold text-ink-2 hover:bg-[rgb(16_36_31/0.06)]">
                Cancel
              </button>
            </>
          ) : speech.hearing ? (
            <span className="flex items-center gap-2 px-1.5 text-[13.5px] font-medium" style={{ color: AI_HUE }}>
              <AiMark size={18} thinking node={AI_HUE} />
              Hearing you…
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  speech.clearError();
                  burstFrom(e.currentTarget, hue, 8);
                  void speech.start();
                }}
                aria-label="Say it instead"
                title="Say it instead (up to a minute; never kept)"
                className="group pointer-events-auto relative grid size-11 shrink-0 place-items-center rounded-full text-paper transition-transform duration-300 hover:scale-110 active:scale-95"
                style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${hue} 72%, white), ${hue})`, boxShadow: `0 10px 24px -10px ${hue}` }}
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
                  <path d="M9 3.5h6v9.5H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7" />
                </svg>
                <span aria-hidden="true" className="absolute inset-0 rounded-full border-2 opacity-0 group-hover:[animation:wave-out_1.2s_ease-out_infinite]" style={{ borderColor: hue }} />
              </button>
              {speech.state === "denied" && <span className="text-[12px] text-breach">The browser blocked the microphone.</span>}
              {speech.error && <span className="text-[12px] text-breach">{speech.error}</span>}
              <span className="ml-auto flex items-center gap-3 pr-2">
                <AiState status={status} has={value.trim().length >= 12} />
                <span className={cn("font-mono text-[10.5px]", value.length > 2800 ? "text-breach" : "text-ink-3/70")}>{value.length}/3000</span>
              </span>
            </>
          )}
        </div>
      </div>
      {alt && (
        <p className="flex shrink-0 flex-wrap items-center gap-2 px-1 text-[13px] text-on-dark/75 [animation:rise_.3s_var(--ease-soft)_both]">
          <AiMark size={14} node={SNAG_AI.node} />
          Heard in {alt.language}.
          <button
            type="button"
            onClick={() => {
              const i = value.lastIndexOf(alt.said);
              if (i >= 0) onChange(value.slice(0, i) + alt.english + value.slice(i + alt.said.length));
              setAlt(null);
            }}
            className="font-semibold text-[#c6f36b] underline underline-offset-2"
          >
            Use the English
          </button>
        </p>
      )}
    </div>
  );
}

function AiState({ status, has }: { status: AiStatus; has: boolean }) {
  if (status === "off" || !has) return null;
  if (status === "reading")
    return (
      <span className="flex items-center gap-1.5 text-[12.5px] font-medium" style={{ color: AI_HUE }}>
        <AiMark size={15} thinking node={AI_HUE} /> Reading…
      </span>
    );
  if (status === "error") return <span className="text-[12px] text-ink-3">Snag AI will try again</span>;
  return (
    <span className="flex items-center gap-1.5 text-[12.5px] text-ink-3">
      <AiMark size={15} node={AI_HUE} /> Read
    </span>
  );
}
