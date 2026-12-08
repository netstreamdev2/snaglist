"use client";

import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useReducedMotion } from "@/lib/motion";
import { SNAG_AI } from "@/lib/ai-types";
import { AiMark } from "@/components/brand/ai-mark";
import { IconArrowRight, IconCheck } from "@/components/icons";
import { burstFrom, useMagnet } from "./fx";

/** Snag AI's colour: violet means "the AI did this", everywhere. */
export const AI_HUE = SNAG_AI.bg;

/** Who set a value: you by hand, the words you typed, Snag AI's read, or the records. */
export type By = "you" | "spotted" | "ai" | "record" | null;

export const BY_WORDS: Record<Exclude<By, null>, string> = {
  you: "Chosen by you",
  spotted: "Spotted in your words",
  ai: "Snag AI's read",
  record: "From the records",
};

/**
 * A step's heading on the dark stage: which step, the question rising word
 * by word, and a line under it. Sized by the window's height, so a scene
 * always fits one screen; the line goes on short screens.
 */
export function StepHead({ n, of, title, hint, aside }: { n: number; of: number; title: string; hint?: ReactNode; aside?: ReactNode }) {
  const words = title.split(" ");
  return (
    <header className="flex shrink-0 flex-wrap items-end gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px] font-semibold tracking-[0.2em] text-on-dark/55 uppercase [animation:rise_.5s_var(--ease-soft)_both]">
          Step {n} of {of}
        </p>
        <h2 id="step-title" tabIndex={-1} className="font-display mt-1 text-[clamp(26px,4.6vh,48px)] leading-[1.02] font-[430] tracking-[-0.015em] text-paper outline-none">
          {/* Each word rises out of its own box; the spaces sit between the boxes (a space at the end of one would vanish). */}
          {words.map((w, i) => (
            <Fragment key={i}>
              <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                <span className="word-in" style={{ "--i": i, "--d": "0.05s" } as CSSProperties}>
                  {w}
                </span>
              </span>
              {i < words.length - 1 && " "}
            </Fragment>
          ))}
        </h2>
        {hint && <p className="mt-1.5 max-w-3xl text-[14px] leading-snug text-on-dark/70 [animation:rise_.6s_var(--ease-soft)_.25s_both] [@media(max-height:760px)]:hidden">{hint}</p>}
      </div>
      {aside}
    </header>
  );
}

/** A light glass panel on the stage: where the reading happens. */
export function Panel({ children, className, id, style }: { children: ReactNode; className?: string; id?: string; style?: CSSProperties }) {
  return (
    <div id={id} className={cn("glass rounded-[24px] p-4 sm:p-5 [@media(min-height:900px)]:p-6", className)} style={style}>
      {children}
    </div>
  );
}

/** "Snag AI" in its own colour: shown beside anything it filled in, so people know what to check. */
export function AiTag({ children = "Snag AI", className }: { children?: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[10.5px] font-semibold", className)} style={{ background: "rgb(75 63 209 / 0.1)", color: AI_HUE }}>
      <AiMark size={12} node={AI_HUE} />
      {children}
    </span>
  );
}

/** A small note of who filled something in, beside a field's name. */
export function ByMark({ by, why, onUndo, dark }: { by: By; why?: string | null; onUndo?: () => void; dark?: boolean }) {
  if (!by || by === "you") return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium tracking-normal normal-case" style={{ color: dark ? "#c9c3ff" : AI_HUE }}>
      <AiMark size={13} node={dark ? SNAG_AI.node : AI_HUE} />
      {why ?? BY_WORDS[by]}
      {onUndo && (
        <button type="button" onClick={onUndo} className={cn("font-semibold underline underline-offset-2", dark ? "text-on-dark/70 decoration-on-dark/30 hover:text-paper" : "text-ink-3 decoration-ink-3/30 hover:text-ink")}>
          Undo
        </button>
      )}
    </span>
  );
}

/**
 * A pick. Solid in the hue with a check when you chose it; tinted with
 * Snag AI's mark when it was filled in for you (tap to take it off). Our
 * square nodes burst out of it as it's picked.
 */
export function Chip({
  on,
  onPick,
  children,
  hue = "var(--color-forest-700)",
  auto,
  title,
  className,
  size = "md",
}: {
  on: boolean;
  onPick: (el: HTMLButtonElement) => void;
  children: ReactNode;
  hue?: string;
  /** On because Snag AI or the words picked it, not you. */
  auto?: boolean;
  title?: string;
  className?: string;
  size?: "md" | "lg";
}) {
  const tinted = on && auto;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={(e) => {
        if (!on) burstFrom(e.currentTarget, hue, 9);
        onPick(e.currentTarget);
      }}
      title={title ?? (tinted ? "Filled in by Snag AI: tap to take it off" : undefined)}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 rounded-xl font-medium transition-[background-color,color,box-shadow,translate,scale] duration-300 hover:-translate-y-0.5 active:scale-[0.97]",
        size === "lg" ? "h-11 px-4 text-[14px]" : "h-9 px-3 text-[13px]",
        on ? (tinted ? "" : "text-paper") : "glass-inset text-ink-2 hover:text-ink",
        className,
      )}
      style={
        tinted
          ? { background: `color-mix(in oklab, ${hue} 12%, rgb(255 253 249 / 0.92))`, color: `color-mix(in oklab, ${hue} 80%, black)`, boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${hue} 45%, transparent), 0 8px 20px -12px ${hue}` }
          : on
            ? { background: `linear-gradient(160deg, color-mix(in oklab, ${hue} 80%, white), ${hue})`, boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.28), 0 10px 22px -10px ${hue}` }
            : undefined
      }
    >
      {tinted ? (
        <AiMark size={14} node={AI_HUE} className="-ml-0.5 shrink-0 [animation:pop-in_.35s_var(--ease-soft)_both]" />
      ) : (
        on && <IconCheck size={14} strokeWidth={2.4} className="-ml-0.5 [animation:pop-in_.35s_var(--ease-soft)_both]" />
      )}
      {children}
    </button>
  );
}

/** A small labelled group of picks. */
export function PickGroup({ label, children, aside }: { label: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <div role="group" aria-label={typeof label === "string" ? label : undefined} className="grid gap-2.5">
      <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
        {label}
        {aside}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

/** The big button that moves you on: leans toward the pointer, glows in the desk's colour, light crossing it. */
export function GoButton({ children, onClick, hue, disabled, title, busy, id }: { children: ReactNode; onClick: (el: HTMLButtonElement) => void; hue: string; disabled?: boolean; title?: string; busy?: boolean; id?: string }) {
  const magnet = useMagnet(7);
  return (
    <button
      ref={magnet}
      id={id}
      type="button"
      disabled={disabled}
      title={title}
      onClick={(e) => onClick(e.currentTarget)}
      className="group relative flex h-12 min-w-48 items-center justify-center gap-2.5 overflow-hidden rounded-2xl px-7 text-[15px] font-semibold text-paper transition-[opacity,scale] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40"
      style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${hue} 72%, white), ${hue} 60%)`, boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.3), 0 18px 40px -16px ${hue}, 0 0 0 1px rgb(255 255 255 / 0.12)` }}
    >
      <span className="relative flex items-center gap-2.5">
        {busy && <AiMark size={17} thinking node={SNAG_AI.node} />}
        {children}
        {!busy && <IconArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-1" />}
      </span>
      <span className="shine" aria-hidden="true" />
    </button>
  );
}

/**
 * Reveals `text` as if it's being typed, about 1.1 s for anything (longer
 * text types faster). Reduced motion, or `run` false, shows it at once.
 */
export function useTypewriter(text: string, run: boolean, delayMs = 0) {
  const reduced = useReducedMotion();
  const [state, setState] = useState({ text, n: run ? 0 : text.length });
  // A new text starts again from nothing (when it's to be typed).
  if (state.text !== text) setState({ text, n: run && !reduced ? 0 : text.length });
  useEffect(() => {
    if (!run || reduced || !text) return;
    const step = Math.max(1, Math.ceil(text.length / 48));
    let n = 0;
    let timer: number | undefined;
    const start = window.setTimeout(() => {
      timer = window.setInterval(() => {
        n = Math.min(text.length, n + step);
        setState({ text, n });
        if (n >= text.length) window.clearInterval(timer);
      }, 22);
    }, delayMs);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [text, run, reduced, delayMs]);
  const n = reduced || !run ? text.length : state.n;
  return { shown: text.slice(0, n), typing: n < text.length };
}

/** Words arriving out of a blur, one after another, starting after `delay` seconds. */
export function BlurWords({ text, delay = 0, className }: { text: string; delay?: number; className?: string }) {
  const words = text.split(/(\s+)/).filter(Boolean);
  let i = 0;
  return (
    <span className={className}>
      {words.map((w, k) =>
        /^\s+$/.test(w) ? (
          w
        ) : (
          <span key={k} className="word-blur" style={{ "--i": i++, "--d": `${delay}s` } as CSSProperties}>
            {w}
          </span>
        ),
      )}
    </span>
  );
}
