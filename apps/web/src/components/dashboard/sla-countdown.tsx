"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { statusMeta, type Ticket } from "@/lib/mock-data";
import { useClock, useLive } from "@/components/live/live-data";
import { IconAlert, IconArrowRight, IconPhone, IconRoute, IconTimer } from "@/components/icons";
import { Avatar, DeskBadge, DeskTag, PriorityMark } from "@/components/ui/primitives";

/* ─────────────────────────────────────────────────────────────
   The overview's headline: the SLA closest to breaking, as a live
   countdown on a ticket. The countdown sits on the stub; the job
   sits on the body. The colour follows how much time is left
   (green → amber → red) and flips to "breached" when it runs out,
   counting up from there. Mock SLA times are "minutes left at
   page load".
   ───────────────────────────────────────────────────────────── */

type Urgency = "ok" | "risk" | "critical" | "breach";

export function urgencyOf(leftSec: number, totalSec: number): Urgency {
  if (leftSec < 0) return "breach";
  if (leftSec <= 3600 || leftSec / totalSec < 0.25) return "critical";
  if (leftSec <= 7200 || leftSec / totalSec < 0.5) return "risk";
  return "ok";
}

const LOOK: Record<Urgency, { label: string; text: string; fill: string; wash: string; ring: string; Icon: typeof IconAlert }> = {
  // Washes stay translucent: the glass still shows through, tinted by how urgent it is.
  ok: { label: "On track", text: "text-forest-700", fill: "bg-forest-600", wash: "", ring: "border-forest-600/50", Icon: IconTimer },
  risk: { label: "At risk", text: "text-risk", fill: "bg-risk", wash: "bg-[linear-gradient(115deg,rgb(253_240_224/0.9)_0%,rgb(255_253_249/0.68)_50%)]", ring: "border-risk/50", Icon: IconTimer },
  critical: { label: "Critical", text: "text-breach", fill: "bg-breach", wash: "bg-[linear-gradient(115deg,rgb(251_229_225/0.9)_0%,rgb(255_253_249/0.68)_50%)]", ring: "border-breach/50", Icon: IconAlert },
  breach: { label: "Breached", text: "text-breach", fill: "bg-breach", wash: "bg-[linear-gradient(115deg,rgb(248_218_212/0.92)_0%,rgb(255_253_249/0.68)_55%)]", ring: "border-breach/60", Icon: IconAlert },
};

/** Whole seconds since mount, measured against the clock so a throttled tab doesn't drift. */
function useElapsedSeconds() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, []);
  return elapsed;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** One digit that rolls: the new value drops in from above while the old one falls away. */
function RollDigit({ value }: { value: string }) {
  const [current, setCurrent] = useState(value);
  const [previous, setPrevious] = useState<string | null>(null);
  if (value !== current) {
    setPrevious(current);
    setCurrent(value);
  }
  return (
    <span className="relative inline-block h-[1em] w-[0.64em] overflow-hidden">
      {previous !== null && (
        <span key={`out-${previous}-${current}`} className="digit-out absolute inset-0 text-center">
          {previous}
        </span>
      )}
      <span key={`in-${current}`} className="digit-in absolute inset-0 text-center">
        {current}
      </span>
    </span>
  );
}

function ClockGroup({ value, label }: { value: number; label: string }) {
  const text = pad(value);
  return (
    <span className="flex flex-col items-center gap-1.5">
      <span className="flex leading-none">
        <RollDigit value={text[0]!} />
        <RollDigit value={text[1]!} />
      </span>
      <span className="print-label text-[8.5px] text-ink-3">{label}</span>
    </span>
  );
}

function Colon() {
  return <span className="blink -mx-[0.04em] self-start leading-none opacity-60">:</span>;
}

/** Time left (or time over) as a rolling clock. */
function Clock({ seconds, className }: { seconds: number; className?: string }) {
  const s = Math.abs(seconds);
  return (
    <div className={cn("code-tag flex items-start font-semibold tracking-[-0.04em]", className)} aria-hidden="true">
      {seconds < 0 && <span className="mr-[0.06em] leading-none">+</span>}
      <ClockGroup value={Math.floor(s / 3600)} label="hrs" />
      <Colon />
      <ClockGroup value={Math.floor((s % 3600) / 60)} label="min" />
      <Colon />
      <ClockGroup value={s % 60} label="sec" />
    </div>
  );
}

const SEGMENTS = 32;

/** The SLA as a row of segments that charge up on arrival, then drain as time runs out. */
function Meter({ leftSec, totalSec, urgency }: { leftSec: number; totalSec: number; urgency: Urgency }) {
  const lit = leftSec <= 0 ? 0 : Math.max(1, Math.ceil((leftSec / totalSec) * SEGMENTS));
  return (
    <div className="flex h-2 gap-[3px]" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span
          key={i}
          className={cn("grow-up relative h-full flex-1 rounded-full transition-colors duration-500", i < lit ? LOOK[urgency].fill : urgency === "breach" ? "bg-breach/15" : "bg-[rgb(16_36_31/0.08)]")}
          style={{ "--i": i } as CSSProperties}
        >
          {i === lit - 1 && <span className="blink absolute inset-0 rounded-full bg-paper/70 [--dur:1.2s]" />}
        </span>
      ))}
    </div>
  );
}

function slaTickets(tickets: Ticket[]) {
  return tickets
    .filter(
      (t): t is Ticket & { slaMinutesLeft: number; slaTotal: number } =>
        t.slaMinutesLeft !== undefined && t.slaTotal !== undefined && !["released", "done", "third_party"].includes(t.status),
    )
    .toSorted((a, b) => a.slaMinutesLeft - b.slaMinutesLeft);
}

function hoursLabel(totalMin: number) {
  return totalMin % 60 === 0 ? `${totalMin / 60}h` : `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`;
}

export function SlaCountdown({ index = 0 }: { index?: number }) {
  const elapsed = useElapsedSeconds();
  const { tickets, people } = useLive();
  const clock = useClock(1000);
  // Real tickets count down from their true due time; demo ones from when the page opened.
  const secondsLeft = (t: Ticket & { slaMinutesLeft: number }) => (t.dueAtMs !== undefined ? Math.round((t.dueAtMs - clock) / 1000) : t.slaMinutesLeft * 60 - elapsed);
  const [lead, ...rest] = slaTickets(tickets);
  if (!lead) return null;

  const totalSec = lead.slaTotal * 60;
  const leftSec = secondsLeft(lead);
  const urgency = urgencyOf(leftSec, totalSec);
  const look = LOOK[urgency];
  const person = people[lead.assignee];
  const minutesLeft = Math.max(0, Math.ceil(leftSec / 60));

  return (
    // Masks clip box-shadows, so the ticket's depth is a soft blurred shadow behind it (a filter on a wrapper would stop the glass blurring the page).
    <div className="relative isolate @container/sla">
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-8 -bottom-1 -z-10 rounded-[32px] bg-forest-950/20 blur-2xl [animation:fade-in_1s_ease_0.4s_both]" />
      <section aria-labelledby="sla-next-title" className={cn("glass sla-glass rise overflow-hidden transition-[background] duration-700", look.wash)} style={{ "--i": index } as CSSProperties}>
        <span className="sla-glass-perf" aria-hidden="true" />
        {(urgency === "critical" || urgency === "breach") && (
          <span aria-hidden="true" className="breathe pointer-events-none absolute -top-24 -left-24 -z-10 size-[420px] rounded-full bg-[radial-gradient(closest-side,rgb(179_38_30/0.16),transparent)]" />
        )}

        <div className="grid @[44rem]/sla:grid-cols-[300px_minmax(0,1fr)]">
          {/* Stub: the countdown */}
          <div className="flex h-[206px] flex-col justify-between p-5 @[44rem]/sla:h-auto @[44rem]/sla:pr-7">
            <h2 id="sla-next-title" className={cn("flex items-center gap-2 text-[12.5px] font-semibold", look.text)}>
              <span className="relative grid size-6 place-items-center">
                {urgency !== "ok" && <span className={cn("ring-out absolute inset-0 rounded-full border", look.ring)} />}
                <look.Icon size={15} />
              </span>
              {urgency === "breach" ? "SLA breached" : "Next SLA breach"}
              <span className={cn("print-label rounded-md border px-1.5 py-0.5", look.ring)}>{look.label}</span>
            </h2>

            <p className="sr-only">
              {lead.code}, {lead.client}: {urgency === "breach" ? "the SLA has been breached" : `${minutesLeft} minutes left on the SLA`}.
            </p>

            <Clock seconds={leftSec} className={cn("mt-3 text-[46px] sm:text-[52px]", look.text)} />

            <div className="mt-3">
              <Meter leftSec={leftSec} totalSec={totalSec} urgency={urgency} />
              <p className="mt-2 flex items-center justify-between text-[11.5px] text-ink-3">
                {urgency === "breach" ? (
                  <span className="font-semibold text-breach">Over by {Math.ceil(-leftSec / 60)} min</span>
                ) : (
                  <span>
                    <span className={cn("font-semibold", look.text)}>{minutesLeft} min</span> left of {hoursLabel(lead.slaTotal)}
                  </span>
                )}
                <span className="code-tag text-[10px]">{Math.round(Math.max(0, 1 - leftSec / totalSec) * 100)}% used</span>
              </p>
            </div>
          </div>

          {/* Body: the job, who's on it, and what's next */}
          <div className="grid gap-5 p-5 @[44rem]/sla:pl-8 @[62rem]/sla:grid-cols-[minmax(0,1fr)_220px]">
            <div className="flex min-w-0 flex-col">
              <div className="flex items-start gap-3">
                <span className="shrink-0">
                  <DeskBadge desk={lead.desk} size={32} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2 text-xs">
                    <span className="code-tag shrink-0 text-[11px] font-semibold text-ink">{lead.code}</span>
                    <span className="text-sand-500">/</span>
                    <DeskTag desk={lead.desk} className="shrink-0" />
                    <span className="text-sand-500">/</span>
                    <span className="truncate font-medium text-ink-2">{lead.client}</span>
                  </div>
                  <p className="mt-1 truncate font-display text-[19px] leading-tight font-[460] text-ink">{lead.title}</p>
                  {(lead.site || lead.asset) && <p className="mt-0.5 truncate text-xs text-ink-3">{[lead.site, lead.asset].filter(Boolean).join(" · ")}</p>}
                </div>
                <PriorityMark priority={lead.priority} />
              </div>

              {person && (
                <div className="mt-3.5 flex items-center gap-2.5 text-xs">
                  <Avatar id={lead.assignee} size={26} />
                  <span className="min-w-0 truncate">
                    <span className="font-semibold text-ink">{person.name}</span>
                    <span className="text-ink-3"> · {statusMeta[lead.status].label}</span>
                    {lead.km !== undefined && (
                      <span className="text-ink-3">
                        {" · "}
                        <IconRoute size={12} className="inline -translate-y-px" /> {lead.km.toFixed(1)} km
                      </span>
                    )}
                  </span>
                </div>
              )}

              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Link
                  href={`/tickets?ticket=${lead.code}`}
                  className="group inline-flex h-10 items-center gap-2 rounded-xl bg-forest-700 px-4 text-[12.5px] font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_10px_22px_-12px_rgb(26_79_67/0.9)] transition hover:-translate-y-px hover:bg-forest-800"
                >
                  Open ticket
                  <IconArrowRight size={15} className="transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
                {/* Call whoever phoned it in, when we have their number */}
                {lead.contactInfo?.phone && (
                  <a href={`tel:${lead.contactInfo.phone.replace(/s+/g, "")}`} className="glass-inset inline-flex h-10 items-center gap-2 rounded-xl px-4 text-[12.5px] font-medium text-ink">
                    <IconPhone size={15} className="text-forest-700" />
                    Call {lead.contactInfo.name.split(" ")[0]}
                  </a>
                )}
              </div>
            </div>

            {rest.length > 0 && (
              <div className="hidden @[62rem]/sla:block @[62rem]/sla:border-l @[62rem]/sla:border-[rgb(16_36_31/0.08)] @[62rem]/sla:pl-5">
                <p className="print-label mb-2 text-ink-3">Up next</p>
                <ul className="space-y-1">
                  {rest.slice(0, 3).map((t) => {
                    const left = secondsLeft(t);
                    const u = urgencyOf(left, t.slaTotal * 60);
                    const m = Math.max(0, Math.ceil(left / 60));
                    return (
                      <li key={t.id}>
                        <Link href={`/tickets?ticket=${t.code}`} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-xs transition-colors hover:bg-paper/70 hover:text-ink">
                          <span className={cn("size-2 shrink-0 rounded-full", LOOK[u].fill)} aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="code-tag block text-[10.5px] font-semibold text-ink">{t.code}</span>
                            <span className="block truncate text-ink-3">{t.client}</span>
                          </span>
                          <span className={cn("code-tag shrink-0 text-[11px] font-semibold", LOOK[u].text)}>
                            {Math.floor(m / 60)}:{pad(m % 60)}
                            <span className="sr-only"> left, {LOOK[u].label}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
