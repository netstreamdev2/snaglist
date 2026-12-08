"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SNAG_AI } from "@/lib/ai-types";
import { AiMark } from "@/components/brand/ai-mark";
import { IconAlert, IconArrowUpRight, IconCheck, IconChevronDown } from "@/components/icons";
import { AI_HUE } from "./bits";
import { useDecode } from "./fx";

/*
 * Snag AI, narrating. It says what it just noticed (the newest thing it
 * picked up: a client, how bad it sounds, an earlier fix) in a line that
 * decodes itself, with a ping. Open it for everything it's noticed and the
 * questions worth asking the caller before they hang up: that opens upward,
 * over the ticket card, so nothing on the screen moves. Under the ticket
 * card on wide screens; a pill at the bottom on narrow ones.
 */

export type AiStatusWord = "waiting" | "following" | "reading" | "writing" | "off" | "error";
export type Insight = { key: string; tone: "ai" | "warn" | "good" | "info"; say: string; text: ReactNode; action?: { label: string; onClick?: () => void; href?: string } };

const BUSY: Partial<Record<AiStatusWord, string>> = {
  reading: "Reading your notes…",
  writing: "Writing it up…",
  off: "Not set up here yet. You can still log it by hand.",
  error: "Lost the thread for a moment. I'll try again as you type.",
};
const TONE: Record<Insight["tone"], string> = { ai: AI_HUE, warn: "#b45309", good: "#1f7a4d", info: "#2f5d8a" };

export function Narrator({
  status,
  insights,
  questions,
  answers,
  onAnswer,
  compact,
}: {
  status: AiStatusWord;
  insights: Insight[];
  questions: string[];
  answers: Record<string, string>;
  onAnswer: (q: string, a: string) => void;
  /** The pill at the bottom of narrow screens. */
  compact?: boolean;
}) {
  // The newest thing noticed becomes the line, with a ping.
  const keys = insights.map((x) => x.key).join("|");
  const [seen, setSeen] = useState<{ keys: string; line: string | null; ping: number }>({ keys: "", line: null, ping: 0 });
  if (seen.keys !== keys) {
    const before = new Set(seen.keys.split("|"));
    const fresh = insights.find((x) => !before.has(x.key));
    setSeen({ keys, line: fresh?.say ?? (insights.some((x) => x.say === seen.line) ? seen.line : (insights[0]?.say ?? null)), ping: fresh ? seen.ping + 1 : seen.ping });
  }
  const busy = status === "reading" || status === "writing";
  const line = BUSY[status] ?? seen.line ?? (status === "waiting" ? "I'm listening. Tell me what's wrong." : "Following along.");
  const shown = useDecode(line, true, 520);
  const [open, setOpen] = useState(false);
  const unanswered = questions.filter((q) => !answers[q]?.trim()).length;

  return (
    <section
      aria-label="Snag AI"
      className="relative shrink-0 text-on-dark"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          setOpen(false);
        }
      }}
    >
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="glass-dark relative z-[1] flex w-full items-center gap-3 rounded-[22px] p-3.5 text-left">
        <span id="narrator-avatar" className="relative grid size-11 shrink-0 place-items-center rounded-[14px] shadow-[inset_0_-2px_0_rgb(0_0_0/0.2),0_10px_24px_-10px_rgb(75_63_209/0.9)]" style={{ background: SNAG_AI.bg, color: SNAG_AI.fg }}>
          <AiMark size={27} thinking={busy} node={SNAG_AI.node} />
          {seen.ping > 0 && <span key={seen.ping} aria-hidden="true" className="absolute inset-0 rounded-[14px] border-2 border-[#c6f36b] [animation:wave-out_.9s_ease-out_both]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[12px] font-semibold tracking-wide text-on-dark/60 uppercase">
            Snag AI
            {unanswered > 0 && (
              <span className="rounded-md bg-[#c6f36b] px-1.5 py-px text-[10px] tracking-normal text-forest-950 normal-case">
                {unanswered} to ask
              </span>
            )}
          </span>
          <span aria-live="polite" className={cn("mt-0.5 block text-[13.5px] leading-snug text-paper", compact && "truncate")}>
            {shown}
          </span>
        </span>
        <IconChevronDown size={16} className={cn("shrink-0 text-on-dark/50 transition-transform duration-300", open && "rotate-180")} />
      </button>

      {open && (insights.length > 0 || questions.length > 0) && (
        <div className="glass-dark stage-scroll-dark absolute inset-x-0 bottom-full z-[2] mb-2 grid max-h-[min(64vh,560px)] gap-4 rounded-[22px] p-4 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.6)] [animation:rise_.35s_var(--ease-soft)_both]">
          {questions.length > 0 && (
            <div className="grid gap-2.5">
              <p className="text-[11.5px] font-semibold tracking-wide text-[#c6f36b] uppercase">Ask the caller</p>
              {questions.map((q, i) => (
                <label key={q} className="grid gap-1.5 [animation:rise_.35s_var(--ease-soft)_both]" style={{ animationDelay: `${i * 60}ms` }}>
                  <span className="text-[13px] leading-snug text-paper">{q}</span>
                  <input
                    value={answers[q] ?? ""}
                    onChange={(e) => onAnswer(q, e.target.value)}
                    maxLength={300}
                    placeholder="Their answer"
                    className="h-9 rounded-lg bg-paper/10 px-3 text-[13px] text-paper shadow-[inset_0_0_0_1px_rgb(255_253_249/0.14)] outline-none transition-shadow placeholder:text-on-dark/40 focus:shadow-[inset_0_0_0_1.5px_#c6f36b]"
                  />
                </label>
              ))}
              <p className="text-[11.5px] text-on-dark/50">The answers go into the write-up.</p>
            </div>
          )}
          {insights.length > 0 && (
            <ul className="grid gap-2.5" aria-label="Noticed">
              {insights.map((x) => (
                <li key={x.key} className="flex items-start gap-2.5 text-[13px] leading-snug [animation:rise_.35s_var(--ease-soft)_both]">
                  <span className="mt-[2px] grid size-4 shrink-0 place-items-center" style={{ color: x.tone === "ai" ? "#c9c3ff" : x.tone === "warn" ? "#f0b56a" : x.tone === "good" ? "#8fd6a8" : "#a9c8ea" }}>
                    {x.tone === "warn" ? <IconAlert size={15} /> : x.tone === "good" ? <IconCheck size={15} strokeWidth={2.2} /> : x.tone === "ai" ? <AiMark size={15} node={SNAG_AI.node} /> : <span className="size-2 rounded-full bg-current" />}
                  </span>
                  <span className="min-w-0 flex-1 text-on-dark/85">
                    {x.text}
                    {x.action &&
                      (x.action.href ? (
                        <a href={x.action.href} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 font-semibold whitespace-nowrap text-paper underline decoration-paper/30 underline-offset-2 hover:decoration-paper">
                          {x.action.label}
                          <IconArrowUpRight size={12} />
                        </a>
                      ) : (
                        <button type="button" onClick={x.action.onClick} className="ml-1.5 font-semibold whitespace-nowrap underline underline-offset-2" style={{ color: TONE[x.tone] === AI_HUE ? "#c6f36b" : "#fffdf9" }}>
                          {x.action.label}
                        </button>
                      ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
