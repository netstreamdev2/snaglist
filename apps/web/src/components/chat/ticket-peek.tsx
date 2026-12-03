"use client";

import Link from "next/link";
import { createContext, useEffect, useRef } from "react";
import { IconArrowRight, IconClose } from "@/components/icons";
import { useClock } from "@/components/live/live-data";
import { PRIORITY_LOOK } from "@/components/tickets/priority-picker";
import { Avatar } from "@/components/ui/avatar";
import type { ChatPerson } from "@/lib/chat-core";
import { cn } from "@/lib/cn";
import { deskMeta, statusMeta, type Ticket } from "@/lib/mock-data";

/*
 * Tickets mentioned in chat. In a message, @SNG-1036 is a small ticket
 * (the user asked for the ticket shape here: half-round notches on both
 * short sides, a tear line after the code). Clicking it opens this window
 * with the essentials (desk, priority, status, the SLA live, client, team)
 * and "View ticket", which opens it in All tickets.
 */

export const TicketPeekContext = createContext<((t: Ticket) => void) | null>(null);

const span = (ms: number) => {
  const m = Math.max(0, Math.round(Math.abs(ms) / 60000));
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${m}m`;
};

function slaLine(t: Ticket, now: number): { text: string; tone: string } {
  if (t.closedAt) return t.slaResult?.met === false ? { text: "Closed · SLA missed", tone: "text-breach" } : { text: "Closed · SLA met", tone: "text-forest-700" };
  if (!t.dueAtMs) return { text: t.slaMinutesLeft !== undefined ? `${span(t.slaMinutesLeft * 60000)} left` : "No SLA clock", tone: "text-ink-2" };
  const at = t.pausedAtMs ?? now;
  const left = t.dueAtMs - at;
  if (t.pausedAtMs) return { text: `Paused · ${span(left)} left when it resumes`, tone: "text-ink-3" };
  if (left <= 0) return { text: `Breached ${span(left)} ago`, tone: "text-breach" };
  const total = t.slaTotal ? t.slaTotal * 60000 : Infinity;
  return { text: `${span(left)} left`, tone: left < total * 0.25 ? "text-[#b45309]" : "text-forest-700" };
}

export function TicketPeek({ ticket: t, me, people, onClose }: { ticket: Ticket; me: string; people: Map<string, ChatPerson>; onClose: () => void }) {
  const now = useClock(1000);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const desk = deskMeta[t.desk];
  const level = t.level ? PRIORITY_LOOK[t.level] : null;
  const sla = slaLine(t, now);
  const team = (t.team ?? [t.assignee]).map((id) => people.get(id)).filter((p): p is ChatPerson => Boolean(p));
  const logged = people.get(t.loggedBy);
  const mine = t.team?.includes(me) || t.loggedBy === me;

  return (
    <div role="dialog" aria-modal="true" aria-label={`${t.code}: ${t.title}`} className="fixed inset-0 z-[70] grid place-items-center bg-forest-950/50 px-4 backdrop-blur-[2px]" onClick={onClose}>
      <div ref={card} tabIndex={-1} onClick={(e) => e.stopPropagation()} className="[animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both] w-full max-w-[440px] border-t-4 bg-paper shadow-[0_30px_60px_-20px_rgba(10,33,28,0.55)] outline-none" style={{ borderTopColor: desk.color }}>
        <div className="flex items-start gap-3 px-5 pt-4">
          <div className="flex flex-1 flex-wrap items-center gap-1.5">
            <span className="px-1.5 py-0.5 text-[11.5px] font-semibold text-paper" style={{ background: desk.color }}>{desk.label}</span>
            {level && <span className="border px-1.5 py-px text-[11.5px] font-semibold" style={{ color: level.tone, borderColor: level.tone }}>{level.label}</span>}
            <span className="border border-sand-300 px-1.5 py-px text-[11.5px] text-ink-2">{t.closedAt ? "Closed" : (statusMeta[t.status]?.label ?? t.status)}</span>
            {mine && !t.closedAt && <span className="border border-forest-700/40 px-1 py-px font-mono text-[10px] text-forest-700">YOURS</span>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1.5 grid size-8 place-items-center text-ink-3 hover:bg-sand-100 hover:text-ink">
            <IconClose size={16} />
          </button>
        </div>

        <div className="px-5 pt-3">
          <p className="font-mono text-[12.5px] text-ink-3">{t.code}</p>
          <h2 className="mt-0.5 font-display text-[23px] leading-tight text-ink">{t.title}</h2>
          {(t.client || t.site) && <p className="mt-1 text-[14px] text-ink-2">{[t.client, t.site].filter(Boolean).join(" · ")}</p>}
        </div>

        <div className="mx-5 mt-4 flex items-center gap-2.5 border border-sand-300 px-3 py-2.5">
          <span className={cn("size-2.5 shrink-0 bg-current", sla.tone)} aria-hidden="true" />
          <span className={cn("flex-1 text-[14.5px] font-semibold tabular-nums", sla.tone)}>{sla.text}</span>
          {!t.closedAt && t.dueAtMs && <span className="font-mono text-[11.5px] text-ink-3">due {new Date(t.dueAtMs).toTimeString().slice(0, 5)}</span>}
        </div>
        {!t.closedAt && t.waiting?.on && <p className="mx-5 mt-2 text-[13px] text-ink-2">Waiting on {t.waiting.on}{t.waiting.ref ? ` · ref ${t.waiting.ref}` : ""}</p>}

        <div className="px-5 pt-4">
          <p className="text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">On it</p>
          {team.length ? (
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-2">
              {team.map((p, i) => (
                <span key={p.id} className="flex items-center gap-2 text-[13.5px] text-ink">
                  <Avatar id={p.id} size={24} />
                  <span className={cn(i === 0 && "font-semibold")}>{p.id === me ? "You" : p.name.split(" ")[0]}{i === 0 && team.length > 1 ? " (lead)" : ""}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[13.5px] text-ink-3">Nobody yet</p>
          )}
          {logged && <p className="mt-2 text-[12.5px] text-ink-3">Logged by {logged.id === me ? "you" : logged.name}{t.openedAgo ? ` · ${t.openedAgo}` : ""}</p>}
        </div>

        <div className="mt-5 flex gap-2 border-t border-sand-200 px-5 py-4">
          <button type="button" onClick={onClose} className="h-10 border border-sand-300 px-4 text-[14px] font-semibold text-ink-2 hover:bg-sand-50">
            Close
          </button>
          <Link href={`/tickets?ticket=${t.code}`} className="flex h-10 flex-1 items-center justify-center gap-2 bg-forest-700 text-[14px] font-semibold text-paper transition-colors hover:bg-forest-800">
            View ticket <IconArrowRight size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}
