"use client";

import Link from "next/link";
import { useLive } from "@/components/live/live-data";
import { AiAvatar } from "@/components/brand/ai-mark";
import { toggleSnagAi } from "@/components/ai/snag-ai";
import { IconArrowRight, IconPlus, IconTimer } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { atRisk, longDay, openTickets } from "@/lib/ticket-stats";
import { Greeting } from "./greeting";

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * The top of the Overview: the day, a greeting in your own kit, what's with
 * you, quick ways in, and today's brief (plain facts counted from the tickets).
 */
export function Hello({ name, me }: { name?: string; me?: string }) {
  const { tickets, nowMs, people } = useLive();
  const open = openTickets(tickets);
  const mine = open.filter((t) => t.needsYou).length;
  const risk = atRisk(tickets);
  const next = risk[0];
  const unassigned = open.filter((t) => !t.team?.length).length;
  const waiting = open.filter((t) => t.status === "waiting" || t.status === "third_party").length;
  const facts = [
    next ? `${next.code}${next.client ? ` for ${next.client}` : ""} ${next.slaMinutesLeft! < 0 ? "has breached its SLA" : "is closest to breaching"}.` : "",
    unassigned ? `${n(unassigned, "ticket has", "tickets have")} no one on ${unassigned === 1 ? "it" : "them"} yet.` : "",
    waiting ? `${n(waiting, "ticket is", "tickets are")} waiting on someone else.` : "",
  ].filter(Boolean);

  return (
    <section className="glass rise flex flex-col overflow-hidden" aria-label="Today">
      {/* A slow light in the corner, behind the words */}
      <span aria-hidden="true" className="pointer-events-none absolute -top-28 -right-20 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(94_142_126/0.32),transparent)] [animation:breathe_9s_ease-in-out_infinite]" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 -z-10 size-72 rounded-full bg-[radial-gradient(closest-side,rgb(227_184_116/0.28),transparent)] [animation:breathe_11s_ease-in-out_-4s_infinite]" />

      <div className="flex-1 p-6 sm:p-7">
        <div className="mb-4 flex items-center gap-3">
          {me && people[me] && <Avatar id={me} size={40} />}
          <p className="eyebrow text-ink-3">{longDay(nowMs)}</p>
        </div>
        <Greeting name={name} />
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-2">
          <span className="font-semibold text-ink">{mine ? `${n(mine, "open ticket")} with you.` : "Nothing is with you right now."}</span> {risk.length ? `${n(risk.length, "SLA needs", "SLAs need")} attention.` : "No SLAs are at risk."}
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/tickets/new"
            className="group inline-flex h-10 items-center gap-2 rounded-xl bg-forest-700 px-4 text-[13px] font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_10px_22px_-12px_rgb(26_79_67/0.9)] transition hover:-translate-y-px hover:bg-forest-800"
          >
            <IconPlus size={17} strokeWidth={2} />
            New ticket
          </Link>
          <button
            type="button"
            onClick={() => toggleSnagAi(true)}
            className="glass-inset lift inline-flex h-10 items-center gap-2 rounded-xl pr-4 pl-1.5 text-[13px] font-semibold text-[#2a2380]"
          >
            <AiAvatar size={28} />
            Ask Snag AI
          </button>
          <a href="#queue" className="glass-inset inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-ink-2 hover:text-ink">
            Your tickets
            <IconArrowRight size={15} />
          </a>
        </div>
      </div>

      {/* Today's brief */}
      <aside className="glass-dark mx-2.5 mb-2.5 rounded-[18px] px-5 py-4" aria-labelledby="brief-title">
        <div className="flex items-center gap-2.5">
          <IconTimer size={17} className="text-sand-400" />
          <p id="brief-title" className="flex-1 text-[12.5px] font-semibold text-paper">
            Today&rsquo;s brief
          </p>
          <span className="print-label text-on-dark-3">{open.length} open</span>
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-on-dark">{facts.length ? facts.join(" ") : open.length ? "Everything open is assigned and on track." : "No open tickets. Log one when the first call comes in."}</p>
      </aside>
    </section>
  );
}
