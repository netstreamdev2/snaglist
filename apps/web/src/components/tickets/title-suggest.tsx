"use client";

import Link from "next/link";
import { useState } from "react";
import { IconAlert, IconArrowRight } from "@/components/icons";
import { cn } from "@/lib/cn";
import { openDuplicate, suggestTickets, ticketWords, type PastTicket, type TicketSuggestion } from "@/lib/ticket-suggest";
import { PRIORITY_LOOK } from "./priority-picker";

/*
 * The title box on Log a ticket, with smart suggestions from earlier
 * tickets: type "wifi" and "Wi-Fi down at reception" comes up with how
 * often it's been logged and how (desk · category · priority). Pick one and
 * the form is set the same way, so repeat issues read the same in every
 * list. ↑/↓ and Enter work from the keyboard; Esc hides the list. If the
 * client picked already has that issue open, it says so (add an update
 * there instead of logging it twice).
 */

const DESK_LABEL = { support: "Support", field: "Field", dev: "Dev" } as const;
const DESK_COLOR = { support: "#0d7a57", field: "#b8873a", dev: "#5b6db5" } as const;

/** Bold the parts of the title that match what's typed. */
function Marked({ title, typed }: { title: string; typed: string[] }) {
  if (!typed.length) return <>{title}</>;
  const parts = title.split(/(\s+)/);
  return (
    <>
      {parts.map((p, i) => {
        const w = ticketWords(p)[0];
        const hit = w && typed.some((t) => w.startsWith(t));
        return hit ? (
          <mark key={i} className="bg-transparent text-forest-800 underline decoration-forest-700/35 decoration-2 underline-offset-[3px]">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        );
      })}
    </>
  );
}

export function TitleWithSuggestions({ value, onChange, past, clientId, clientName, picked, onPick }: { value: string; onChange: (v: string) => void; past: PastTicket[]; clientId: string | null; clientName: string | null; picked: string | null; onPick: (s: TicketSuggestion) => void }) {
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [cursor, setCursor] = useState(0);
  const draft = { title: value, clientId, client: clientName };
  const list = suggestTickets(past, draft);
  const dup = openDuplicate(past, draft);
  const typed = ticketWords(draft.title);
  const show = focus && !hidden && list.length > 0 && picked !== ticketWords(value).join(" ");
  const at = Math.min(cursor, list.length - 1);

  const pick = (s: TicketSuggestion) => {
    onPick(s);
    setHidden(true);
  };

  return (
    <div className="relative grid gap-2">
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setHidden(false);
          setCursor(0);
        }}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setCursor((c) => (c + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(list[at]!);
          } else if (e.key === "Escape") setHidden(true);
        }}
        maxLength={140}
        placeholder="e.g. Phones down across reception"
        aria-label="Title"
        role="combobox"
        aria-expanded={show}
        aria-controls="title-suggestions"
        aria-autocomplete="list"
        className="h-14 border border-sand-300 bg-paper px-4 text-[18px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-3 focus:border-forest-700"
      />

      {show && (
        <div id="title-suggestions" role="listbox" aria-label="Earlier tickets like this" className="absolute inset-x-0 top-[calc(3.5rem+4px)] z-20 border border-forest-700 bg-paper shadow-[0_18px_40px_-22px_rgba(10,33,28,0.55)] [animation:rise_.2s_cubic-bezier(0.22,0.8,0.24,1)_both]">
          <p className="flex items-center justify-between border-b border-sand-200 px-4 py-2 font-mono text-[10px] tracking-[0.08em] text-ink-3 uppercase">
            <span>{typed.length ? "Logged before" : `Usual for ${clientName}`}</span>
            <span className="hidden sm:inline">↑↓ · Enter to use · Esc</span>
          </p>
          {list.map((s, i) => {
            const look = PRIORITY_LOOK[s.priority as keyof typeof PRIORITY_LOOK];
            return (
              <button
                key={s.key}
                type="button"
                role="option"
                aria-selected={i === at}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setCursor(i)}
                onClick={() => pick(s)}
                className={cn("flex w-full items-center gap-3 border-l-[3px] px-4 py-2.5 text-left transition-colors [animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both] [animation-delay:calc(var(--i)*35ms)]", i === at ? "bg-forest-50" : "bg-paper")}
                style={{ borderLeftColor: DESK_COLOR[s.desk], ["--i" as string]: i }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink">
                    <Marked title={s.title} typed={typed} />
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-3">
                    <span>{DESK_LABEL[s.desk]}</span>
                    {s.category && <span>· {s.category}</span>}
                    <span>·</span>
                    <span className="font-semibold" style={{ color: look?.tone }}>
                      {look?.label ?? s.priority}
                    </span>
                    <span>· last SNG-{s.lastNumber}</span>
                  </span>
                </span>
                {s.openHere ? (
                  <span className="shrink-0 border border-[#e8c48a] bg-[#fdf6e9] px-1.5 py-0.5 font-mono text-[10px] tracking-[0.06em] text-[#8a5a16] uppercase">Open · SNG-{s.openHere.number}</span>
                ) : s.sameClient ? (
                  <span className="shrink-0 border border-sand-300 px-1.5 py-0.5 font-mono text-[10px] tracking-[0.06em] text-ink-2 uppercase">Theirs before</span>
                ) : null}
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-[15px] leading-none font-semibold text-ink tabular-nums">{s.count}×</span>
                  <span className="text-[10.5px] text-ink-3">logged</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {dup && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-[#e8c48a] bg-[#fdf6e9] px-3.5 py-2.5 text-[13px] text-[#6b4a12] [animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both]">
          <IconAlert size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <b>{clientName}</b> already has <b className="font-mono text-[12px]">SNG-{dup.number}</b> “{dup.title}” open. Add an update there instead of logging it twice?
          </span>
          <Link href={`/tickets?ticket=SNG-${dup.number}`} className="flex shrink-0 items-center gap-1.5 font-semibold text-[#6b4a12] underline decoration-[#b8873a]/50 underline-offset-2 hover:text-ink">
            Open SNG-{dup.number} <IconArrowRight size={13} />
          </Link>
        </div>
      )}
    </div>
  );
}
