"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";
import type { Desk, Priority } from "@/lib/mock-data";
import { useInView, usePageVisible, useReducedMotion } from "@/lib/motion";
import { SignedOffStamp } from "@/components/brand/signed-off-stamp";
import { IconCamera, IconCheck, IconHardHat, IconNavigate, IconPhone, IconTeam, IconTimer, type IconProps } from "@/components/icons";
import { Avatar, DeskBadge, DeskTag, PriorityMark } from "@/components/ui/primitives";
import { Odometer } from "@/components/ui/odometer";

/* ─────────────────────────────────────────────────────────────
   The live story on the sign-in page: one ticket at a time walks
   from a customer's phone call to a signed-off job, then slides
   away and the next one arrives. Decorative (aria-hidden); the
   headline next to it says the same thing in words.
   ───────────────────────────────────────────────────────────── */

type Story = {
  code: string;
  desk: Desk;
  priority: Priority;
  client: string;
  site: string;
  title: string;
  caller: string;
  loggedBy: string;
  loggedAt: string;
  tech: string;
  techName: string;
  techNote: string;
  km: string;
  eta: string;
  steps: [string, string];
  signer: string;
  signedAt: string;
  slaMet: string;
};

const STORIES: Story[] = [
  {
    code: "SNG-1043",
    desk: "support",
    priority: 1,
    client: "Oakridge Logistics",
    site: "Server room, Block B",
    title: "Switch SW-02 is down, warehouse offline",
    caller: "Ravi Pillay",
    loggedBy: "Naledi",
    loggedAt: "08:42",
    tech: "u-sipho",
    techName: "Sipho Ndlovu",
    techNote: "Nearest technician",
    km: "12.4",
    eta: "18 min",
    steps: ["Swap the faulty PoE switch", "Test scanners on lines 1–4"],
    signer: "R. Pillay",
    signedAt: "10:56",
    slaMet: "SLA met · 2h 14m",
  },
  {
    code: "SNG-1044",
    desk: "field",
    priority: 2,
    client: "Marula Hotel",
    site: "Reception, ground floor",
    title: "No dial tone on lines 4–6",
    caller: "Thuli Dlamini",
    loggedBy: "Naledi",
    loggedAt: "11:05",
    tech: "u-jonah",
    techName: "Jonah Keller",
    techNote: "Has the patch tools on board",
    km: "27.8",
    eta: "31 min",
    steps: ["Re-terminate the patch panel", "Test lines 4, 5 and 6"],
    signer: "T. Dlamini",
    signedAt: "12:48",
    slaMet: "SLA met · 58m",
  },
  {
    code: "SNG-1045",
    desk: "support",
    priority: 2,
    client: "Larch Medical",
    site: "Consulting rooms 2–3",
    title: "Wi-Fi drops every 20 minutes",
    caller: "Dr. Anke Vos",
    loggedBy: "Lerato",
    loggedAt: "13:20",
    tech: "u-mpho",
    techName: "Mpho Dube",
    techNote: "Already in the area",
    km: "08.6",
    eta: "12 min",
    steps: ["Move the access point off channel 6", "Update the controller firmware"],
    signer: "A. Vos",
    signedAt: "14:31",
    slaMet: "SLA met · 1h 40m",
  },
];

const STAGES = [
  { label: "Logged", chip: "New call", ms: 2100 },
  { label: "Assigned", chip: "Assigned", ms: 2100 },
  { label: "En route", chip: "On the way", ms: 2900 },
  { label: "On site", chip: "In progress", ms: 2700 },
  { label: "Signed off", chip: "Signed off", ms: 3400 },
] as const;

const LAST = STAGES.length - 1;
const EXIT_MS = 620;
/** Lets the logo and headline land before the first ticket starts moving. */
const FIRST_DELAY_MS = 1200;

type Clock = { n: number; stage: number; leaving: boolean };

/**
 * Walks the story forward on timers. Pauses while the tab is hidden or the
 * story is off screen (including display:none), and holds still on the
 * finished, signed-off frame for people who prefer reduced motion.
 */
function useStoryClock(ref: RefObject<HTMLElement | null>) {
  const reduced = useReducedMotion();
  const visible = usePageVisible();
  const inView = useInView(ref);
  const [clock, setClock] = useState<Clock>({ n: 0, stage: 0, leaving: false });
  const running = visible && inView && !reduced;

  useEffect(() => {
    if (!running) return;
    const base = clock.leaving ? EXIT_MS : STAGES[clock.stage]!.ms;
    const first = clock.n === 0 && clock.stage === 0 && !clock.leaving;
    const timer = window.setTimeout(
      () =>
        setClock((c) => {
          if (c.leaving) return { n: c.n + 1, stage: 0, leaving: false };
          if (c.stage === LAST) return { ...c, leaving: true };
          return { ...c, stage: c.stage + 1 };
        }),
      first ? base + FIRST_DELAY_MS : base,
    );
    return () => window.clearTimeout(timer);
  }, [running, clock]);

  return reduced ? { n: 0, stage: LAST, leaving: false } : clock;
}

/* ── Desktop: the full card ─────────────────────────────────── */

export function SnagStory() {
  const root = useRef<HTMLDivElement>(null);
  const { n, stage, leaving } = useStoryClock(root);
  const story = STORIES[n % STORIES.length]!;
  const signed = stage === LAST;

  return (
    <div ref={root} className="story-stage w-full max-w-[460px]" aria-hidden="true">
      <div className="mb-5 flex items-center justify-between">
        <span className="print-label flex items-center gap-2 text-on-dark-2">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ping bg-sand-400/60" />
            <span className="relative size-2 bg-sand-400" />
          </span>
          Live board
        </span>
        <span className="print-label flex items-center gap-2 text-on-dark-2">
          Signed off today
          <Odometer value={String(12 + n + (signed ? 1 : 0))} className="text-[13px] text-paper" />
        </span>
      </div>

      <div className="story-tilt relative h-[292px]">
        {/* The pile of tickets waiting behind this one */}
        <div className="absolute inset-x-8 top-6 -bottom-[18px] border border-on-dark/10 bg-on-dark/[0.04] [transform:translateZ(-70px)]" />
        <div className="absolute inset-x-4 top-3 -bottom-[9px] border border-on-dark/15 bg-on-dark/[0.07] [transform:translateZ(-35px)]" />

        <div key={n} className={cn("absolute inset-0", leaving ? "story-out" : "story-in")} style={{ "--d": n === 0 ? "0.85s" : "0s" } as CSSProperties}>
          <StoryCard story={story} stage={stage} />
          {signed && (
            <SignedOffStamp
              className="slam pointer-events-none absolute right-5 bottom-14 size-[104px] text-forest-700/85 mix-blend-multiply [--d:1.05s] [--stamp-r:-14deg] [transform:translateZ(40px)]"
              date={story.signedAt}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function StoryCard({ story, stage }: { story: Story; stage: number }) {
  const signed = stage === LAST;
  return (
    <article
      className={cn(
        "relative h-full overflow-hidden text-ink shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_28px_56px_-16px_rgb(3_16_13/0.6)] transition-colors duration-700",
        signed ? "bg-[#f6faf7]" : "bg-paper",
      )}
    >
      <div className="flex items-start gap-3 px-5 pt-4">
        <span className="shrink-0">
          <DeskBadge desk={story.desk} size={34} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="code-tag shrink-0 text-[11px] font-semibold text-ink">{story.code}</span>
            <span className="text-sand-500">/</span>
            <DeskTag desk={story.desk} className="shrink-0" />
            <span className="text-sand-500">/</span>
            <span className="truncate font-medium text-ink-2">{story.client}</span>
          </div>
          <p className="mt-1.5 truncate text-[15px] leading-snug font-semibold tracking-[-0.01em]">{story.title}</p>
          <p className="mt-0.5 truncate text-xs text-ink-3">{story.site}</p>
        </div>
        <span className="pt-0.5">
          <PriorityMark priority={story.priority} />
        </span>
      </div>

      <Timeline stage={stage} />

      <div className="relative mx-5 mt-3 h-[100px]">
        <div key={stage} className="panel-in absolute inset-0">
          {stage === 0 && <LoggedPanel story={story} />}
          {stage === 1 && <AssignedPanel story={story} />}
          {stage === 2 && <RoutePanel story={story} />}
          {stage === 3 && <OnSitePanel story={story} />}
          {stage === 4 && <SignedPanel story={story} />}
        </div>
      </div>

      <footer className="absolute inset-x-0 bottom-0 flex h-12 items-center gap-3 border-t border-sand-300/70 px-5">
        <StageChip stage={stage} />
        <SlaMeter stage={stage} story={story} />
        <span className="ml-auto">
          {stage >= 1 && (
            <span className="pop-in inline-block">
              <Avatar id={story.tech} size={26} />
            </span>
          )}
        </span>
      </footer>

      {signed && (
        <span
          aria-hidden="true"
          className="glint pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.75),transparent)] [--d:0.6s]"
        />
      )}
    </article>
  );
}

function Timeline({ stage }: { stage: number }) {
  return (
    <ol className="relative mx-5 mt-4 grid grid-cols-5">
      <span className="absolute top-[5px] right-[10%] left-[10%] h-px bg-sand-300" />
      <span
        className="absolute top-[5px] left-[10%] h-px w-[80%] origin-left bg-forest-700 transition-transform duration-700 ease-soft"
        style={{ transform: `scaleX(${stage / LAST})` }}
      />
      {STAGES.map((s, i) => {
        const done = i < stage || (i === LAST && stage === LAST);
        const live = i === stage && !done;
        return (
          <li key={s.label} className="relative flex flex-col items-center gap-1.5">
            <span
              className={cn(
                "relative size-[11px] border transition-colors duration-300",
                done ? "border-forest-700 bg-forest-700" : live ? "live-node border-forest-700 bg-paper" : "border-sand-400 bg-paper",
              )}
            />
            <span className={cn("print-label text-[8.5px] transition-colors duration-300", i <= stage ? "text-ink-2" : "text-ink-3/50")}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/* ── Stage panels ───────────────────────────────────────────── */

function PanelRow({ visual, children }: { visual: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full items-center gap-4">
      {visual}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function LoggedPanel({ story }: { story: Story }) {
  return (
    <PanelRow
      visual={
        <span className="relative grid size-12 shrink-0 place-items-center bg-forest-50 text-forest-700">
          <span className="ring-out absolute inset-0 border border-forest-600/60" />
          <span className="ring-out absolute inset-0 border border-forest-600/60 [--d:0.55s]" />
          <IconPhone size={22} className="ring-phone" />
        </span>
      }
    >
      <p className="text-[13px] font-semibold text-ink">{story.loggedBy} logged a call</p>
      <p className="mt-0.5 truncate text-xs text-ink-3">
        {story.caller}, {story.client}
      </p>
      <p className="code-tag mt-2 text-[10px] text-ink-3">Phone · {story.loggedAt}</p>
    </PanelRow>
  );
}

function AssignedPanel({ story }: { story: Story }) {
  return (
    <PanelRow
      visual={
        <span className="fly-in shrink-0">
          <Avatar id={story.tech} size={48} />
        </span>
      }
    >
      <p className="text-[13px] font-semibold text-ink">Assigned to {story.techName}</p>
      <p className="mt-0.5 truncate text-xs text-ink-3">{story.techNote}</p>
      <p className="code-tag pop-in mt-2 inline-flex items-center gap-1.5 text-[10px] text-forest-700 [--d:0.5s]">
        <IconTimer size={13} /> SLA clock running
      </p>
    </PanelRow>
  );
}

/** An orthogonal route (like the icons' circuits) drawing itself, with the van riding the leading edge. */
function RoutePanel({ story }: { story: Story }) {
  const line = useRef<SVGPathElement>(null);
  const van = useRef<SVGRectElement>(null);

  useEffect(() => {
    const path = line.current;
    const car = van.current;
    if (!path || !car) return;
    const length = path.getTotalLength();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = 2100;
    let start = 0;
    let frame = 0;
    path.style.strokeDasharray = String(length);

    const step = (now: number) => {
      if (!start) start = now;
      const t = reduced ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      path.style.strokeDashoffset = String(length * (1 - eased));
      const point = path.getPointAtLength(length * eased);
      car.setAttribute("x", String(point.x - 4));
      car.setAttribute("y", String(point.y - 4));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);

  const route = "M16 76 H72 V44 H140 V64 H204 V26 H268";

  return (
    <div className="flex h-full items-stretch gap-4">
      <svg viewBox="0 0 288 96" preserveAspectRatio="xMidYMid slice" className="h-full min-w-0 flex-1 border border-sand-300 bg-sand-50" fill="none">
        {Array.from({ length: 17 }, (_, i) => (
          <path key={`v${i}`} d={`M${i * 18} 0V96`} stroke="var(--color-sand-300)" strokeOpacity={0.55} strokeWidth={0.6} />
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <path key={`h${i}`} d={`M0 ${i * 18 + 6}H288`} stroke="var(--color-sand-300)" strokeOpacity={0.55} strokeWidth={0.6} />
        ))}
        <rect x="84" y="8" width="44" height="24" fill="var(--color-sand-200)" />
        <rect x="150" y="72" width="40" height="18" fill="var(--color-sand-200)" />
        <rect x="216" y="44" width="52" height="30" fill="var(--color-sand-200)" />
        <path d={route} stroke="var(--color-sand-400)" strokeWidth={2} strokeDasharray="3 4" />
        <path ref={line} d={route} stroke="var(--color-forest-700)" strokeWidth={3} strokeLinecap="square" strokeLinejoin="miter" />
        <rect x="11" y="71" width="10" height="10" fill="var(--color-forest-700)" />
        <rect x="262" y="20" width="12" height="12" fill="none" stroke="var(--color-desk-field)" strokeWidth={2} />
        <rect x="265.5" y="23.5" width="5" height="5" fill="var(--color-desk-field)" />
        <rect ref={van} x="12" y="72" width="8" height="8" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth={1.6} />
      </svg>
      <div className="flex w-[92px] shrink-0 flex-col justify-center">
        <span className="print-label text-ink-3">Road distance</span>
        <span className="code-tag mt-1.5 flex items-baseline gap-1 text-[24px] font-semibold tracking-[-0.02em] text-ink">
          <Odometer value={story.km} />
          <span className="text-[11px] font-medium text-ink-3">km</span>
        </span>
        <span className="code-tag mt-1.5 inline-flex items-center gap-1 text-[10px] text-ink-3">
          <IconNavigate size={12} /> ETA {story.eta}
        </span>
      </div>
    </div>
  );
}

function OnSitePanel({ story }: { story: Story }) {
  return (
    <ul className="flex h-full flex-col justify-center gap-2.5">
      {story.steps.map((step, i) => (
        <li key={step} className="flex items-center gap-3">
          <span
            className="check-fill grid size-[18px] shrink-0 place-items-center border border-sand-500 text-paper"
            style={{ "--d": `${0.45 + i * 0.75}s` } as CSSProperties}
          >
            <svg viewBox="0 0 24 24" className="size-[14px]" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="square">
              <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="draw" style={{ "--d": `${0.55 + i * 0.75}s`, "--dur": "0.3s" } as CSSProperties} />
            </svg>
          </span>
          <span className="truncate text-[13px] text-ink-2">{step}</span>
        </li>
      ))}
      <li className="pop-in flex items-center gap-2 text-xs text-ink-3 [--d:1.95s]">
        <IconCamera size={15} className="text-forest-700" /> 2 photos added to the job
      </li>
    </ul>
  );
}

function SignedPanel({ story }: { story: Story }) {
  return (
    <div className="flex h-full flex-col justify-center pr-[124px]">
      <svg viewBox="0 0 200 48" className="h-[44px] w-full max-w-[190px] text-ink" fill="none">
        <path
          d="M6 38 C 12 16, 22 8, 26 20 S 22 44, 32 36 S 46 12, 52 22 S 50 40, 60 34 C 68 29, 70 20, 78 24 S 82 38, 92 32 C 102 26, 106 18, 116 24 S 124 36, 136 28 C 150 20, 170 26, 194 20"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          className="draw"
          style={{ "--d": "0.1s", "--dur": "1.1s" } as CSSProperties}
        />
      </svg>
      <span className="block h-px w-full max-w-[190px] bg-sand-400" />
      <p className="mt-1.5 truncate text-xs text-ink-3">
        <span className="font-semibold text-ink">{story.signer}</span>, {story.client} · {story.signedAt}
      </p>
    </div>
  );
}

/* ── Footer bits ────────────────────────────────────────────── */

const CHIPS: { Icon: (p: IconProps) => ReactNode; tone: string }[] = [
  { Icon: IconPhone, tone: "bg-sand-100 text-ink-2" },
  { Icon: IconTeam, tone: "bg-forest-50 text-forest-800" },
  { Icon: IconNavigate, tone: "bg-[#f6eedf] text-[#7d5a1f]" },
  { Icon: IconHardHat, tone: "bg-forest-50 text-forest-800" },
  { Icon: IconCheck, tone: "bg-forest-700 text-paper" },
];

function StageChip({ stage }: { stage: number }) {
  const { Icon, tone } = CHIPS[stage]!;
  return (
    <span className="inline-flex h-6 shrink-0 overflow-hidden">
      <span key={stage} className={cn("chip-in inline-flex items-center gap-1.5 px-2 text-[11px] font-semibold", tone)}>
        <Icon size={13} strokeWidth={2} />
        {STAGES[stage]!.chip}
      </span>
    </span>
  );
}

function SlaMeter({ stage, story }: { stage: number; story: Story }) {
  const signed = stage === LAST;
  const used = [0.04, 0.16, 0.4, 0.62, 0.7][stage] ?? 0;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="relative h-1 w-16 shrink-0 bg-sand-200">
        <span
          className={cn("absolute inset-y-0 left-0 w-full origin-left transition-[transform,background-color] duration-1000 ease-soft", signed ? "bg-ok" : "bg-forest-500")}
          style={{ transform: `scaleX(${used})` }}
        />
      </span>
      <span className={cn("code-tag truncate text-[10px]", signed ? "font-semibold text-ok" : "text-ink-3")}>{signed ? story.slaMet : "SLA"}</span>
    </span>
  );
}

/* ── Phones: the same story as a one-line ticker ────────────── */

export function SnagTicker() {
  const root = useRef<HTMLDivElement>(null);
  const { n, stage, leaving } = useStoryClock(root);
  const story = STORIES[n % STORIES.length]!;

  return (
    <div ref={root} aria-hidden="true" className="mt-6 border border-on-dark/15 bg-on-dark/[0.06] p-3">
      <div key={n} className={cn("flex items-center gap-3", leaving ? "ticker-out" : "panel-in")}>
        <StageChip stage={stage} />
        <p className="min-w-0 flex-1 truncate text-[13px] text-paper">
          <span className="code-tag mr-1.5 text-[11px] text-on-dark-3">{story.code}</span>
          {story.title}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-5 gap-1">
        {STAGES.map((s, i) => (
          <span key={s.label} className={cn("h-[3px] transition-colors duration-500", i <= stage ? "bg-sand-400" : "bg-on-dark/15")} />
        ))}
      </div>
    </div>
  );
}
