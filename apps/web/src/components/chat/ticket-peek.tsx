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
    <div role="dialog" aria-modal="true" aria-label={`${t.code}: ${t.title}`} data-look="glass" className="fixed inset-0 z-[70] grid place-items-center bg-[rgb(7_24_20/0.42)] px-4 backdrop-blur-[8px] [animation:stage-veil-in_.3s_var(--ease-soft)_both]" onClick={onClose}>
      <div ref={card} tabIndex={-1} onClick={(e) => e.stopPropagation()} className="glass relative w-full max-w-[440px] overflow-hidden rounded-[26px] outline-none [animation:pop-in_.4s_var(--ease-soft)_both]">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24" style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${desk.color} 16%, transparent), transparent)` }} />
        <div className="relative flex items-start gap-3 px-5 pt-4">
          <div className="flex flex-1 flex-wrap items-center gap-1.5">
            <span className="rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold text-paper" style={{ background: desk.color }}>{desk.label}</span>
            {level && <span className="rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold text-paper" style={{ background: level.tone }}>{level.label}</span>}
            <span className="rounded-md bg-[rgb(16_36_31/0.06)] px-1.5 py-0.5 text-[11.5px] text-ink-2">{t.closedAt ? "Closed" : (statusMeta[t.status]?.label ?? t.status)}</span>
            {mine && !t.closedAt && <span className="rounded-md bg-forest-700 px-1.5 py-0.5 text-[10.5px] font-semibold text-paper">Yours</span>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1.5 grid size-9 place-items-center rounded-full text-ink-3 hover:bg-[rgb(16_36_31/0.06)] hover:text-ink">
            <IconClose size={16} />
          </button>
        </div>

        <div className="relative px-5 pt-3">
          <p className="font-mono text-[12.5px] text-ink-3">{t.code}</p>
          <h2 className="mt-0.5 font-display text-[23px] leading-tight text-ink">{t.title}</h2>
          {(t.client || t.site) && <p className="mt-1 text-[14px] text-ink-2">{[t.client, t.site].filter(Boolean).join(" · ")}</p>}
        </div>

        <div className="mx-5 mt-4 flex items-center gap-2.5 rounded-2xl bg-paper/80 px-3 py-2.5 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)]">
          <span className={cn("size-2.5 shrink-0 rounded-full bg-current", sla.tone)} aria-hidden="true" />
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

        <div className="mt-5 flex gap-2 border-t border-[rgb(16_36_31/0.07)] px-5 py-4">
          <button type="button" onClick={onClose} className="h-10 rounded-xl bg-[rgb(16_36_31/0.05)] px-4 text-[14px] font-semibold text-ink-2 hover:bg-[rgb(16_36_31/0.09)]">
            Close
          </button>
          <Link href={`/tickets?ticket=${t.code}`} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-forest-700 text-[14px] font-semibold text-paper transition-colors hover:bg-forest-800">
            View ticket <IconArrowRight size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}
