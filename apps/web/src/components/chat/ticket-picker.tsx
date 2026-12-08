"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { IconHash, IconSearch } from "@/components/icons";
import { pickTickets, type TicketLike } from "@/lib/chat-core";
import { cn } from "@/lib/cn";
import { deskMeta, statusMeta, type Ticket } from "@/lib/mock-data";

/*
 * "Mention a ticket": the four that matter most to you right now (yours
 * first, most urgent first), then a search box right above the message
 * bar. Search by number (1036, SNG-1036) or by words in the title or
 * client; closed tickets turn up in a search too. Picking one puts the
 * usual @SNG-1036 chip in the message. ↑/↓ to move, Enter to pick, Esc
 * to close.
 */

export const ticketLike = (me: string) => (t: Ticket): TicketLike => ({
  number: Number(t.code.replace(/\D/g, "")) || 0,
  title: t.title,
  client: t.client ?? null,
  open: !t.closedAt,
  mine: Boolean(t.team?.includes(me) || t.loggedBy === me),
  dueMs: t.dueAtMs ?? null,
});

export function TicketRow({ t, me, active }: { t: Ticket; me: string; active?: boolean }) {
  const mine = t.team?.includes(me) || t.loggedBy === me;
  return (
    <span className={cn("flex w-full min-w-0 items-start gap-2.5 text-left", active && "text-ink")}>
      <span className="mt-[5px] size-2 shrink-0 rounded-full" style={{ background: deskMeta[t.desk].color }} aria-hidden="true" />
      <span className="mt-px shrink-0 font-mono text-[12px] text-ink">{t.code}</span>
      <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-ink-2">
        {t.title}
        {t.client && <span className="text-ink-3"> · {t.client}</span>}
      </span>
      {mine && !t.closedAt && <span className="mt-px hidden shrink-0 rounded-md bg-forest-700 px-1.5 py-px text-[10px] font-semibold text-paper sm:inline">Yours</span>}
      <span className="mt-px shrink-0 text-[11.5px] text-ink-3">{t.closedAt ? "Closed" : statusMeta[t.status]?.label}</span>
    </span>
  );
}

export function TicketPicker({ tickets, me, onPick, onClose }: { tickets: Ticket[]; me: string; onPick: (t: Ticket) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const see = useMemo(() => ticketLike(me), [me]);
  const found = useMemo(() => pickTickets(tickets, q, see, q.trim() ? 6 : 4), [tickets, q, see]);

  useEffect(() => {
    input.current?.focus();
    // A click anywhere else closes it.
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [onClose]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") return (e.preventDefault(), onClose());
    if (!found.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setPick((p) => (p + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      onPick(found[pick] ?? found[0]!);
    }
  };

  return (
    <div ref={box} role="dialog" aria-label="Mention a ticket" className="[animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both] absolute right-0 bottom-full left-0 z-30 mb-2 overflow-hidden rounded-2xl bg-paper/95 shadow-[0_0_0_1px_rgb(16_36_31/0.08),0_-18px_40px_-20px_rgba(10,33,28,0.5)] backdrop-blur-md">
      <div className="flex items-center gap-2 border-b border-[rgb(16_36_31/0.07)] px-3 py-2.5">
        <IconHash size={14} className="text-forest-700" />
        <span className="text-[12px] font-semibold tracking-wide text-ink uppercase">Mention a ticket</span>
        <span className="ml-auto text-[11px] text-ink-3">{q.trim() ? `${found.length || "No"} match${found.length === 1 ? "" : "es"}` : "Yours first, most urgent first"}</span>
      </div>
      <ul role="listbox" className="stage-scroll max-h-72 p-1">
        {found.map((t, i) => (
          <li key={t.id} className="[animation:rise_.28s_cubic-bezier(0.22,0.8,0.24,1)_both] [animation-delay:calc(var(--i)*30ms)]" style={{ ["--i" as string]: i }}>
            <button
              type="button"
              role="option"
              aria-selected={i === pick}
              onMouseEnter={() => setPick(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(t)}
              className={cn("flex w-full items-center rounded-xl px-3 py-2", i === pick ? "bg-forest-700/10" : "hover:bg-[rgb(16_36_31/0.04)]")}
            >
              <TicketRow t={t} me={me} active={i === pick} />
            </button>
          </li>
        ))}
        {!found.length && <li className="px-3 py-3 text-[13px] text-ink-3">{q.trim() ? <>No ticket matches “{q.trim()}”. Try the number, or another word from the title.</> : "No open tickets right now. Search to find a closed one."}</li>}
      </ul>
      <label className="flex items-center gap-2 border-t border-[rgb(16_36_31/0.07)] bg-[rgb(16_36_31/0.03)] px-3">
        <IconSearch size={15} className="shrink-0 text-forest-700" />
        <input
          ref={input}
          value={q}
          onChange={(e) => (setQ(e.target.value), setPick(0))}
          onKeyDown={onKey}
          placeholder="Search by SNG number, title or client"
          aria-label="Search tickets"
          className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
        />
        <span className="hidden text-[11px] text-ink-3 sm:inline">↑↓ · Enter · Esc</span>
      </label>
    </div>
  );
}
