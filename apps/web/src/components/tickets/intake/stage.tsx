"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AiMark } from "@/components/brand/ai-mark";
import { LogoMark } from "@/components/brand/logo";
import { IconClose } from "@/components/icons";
import { SNAG_AI } from "@/lib/ai-types";
import { prefersReducedMotion } from "@/lib/motion";
import { useMagnet } from "./fx";

/*
 * The stage (2026-12-05, "something cinematic"): logging a ticket takes over
 * the screen. Whatever you were looking at stays behind it, blurred and
 * dimmed under a forest veil whose light takes the colour of the desk
 * you're on (or hovering). A soft light follows the pointer. Esc or the
 * close button leaves (asking first when something's been typed).
 *
 * Opened from a link inside the console it's an intercepted route over the
 * page you were on (app/(app)/(workspace)/@modal), and leaving goes back;
 * opened directly it's the /tickets/new page itself, and leaving goes to
 * All tickets.
 */

export type StageVariant = "modal" | "page";

const LIGHTS: { x: string; y: string; w: string; o: number; mix: string; tx: string; ty: string; dur: string; d?: string }[] = [
  { x: "-14%", y: "-24%", w: "58vw", o: 0.42, mix: "85%", tx: "9%", ty: "7%", dur: "40s" },
  { x: "62%", y: "-20%", w: "48vw", o: 0.32, mix: "55%", tx: "-8%", ty: "10%", dur: "48s", d: "-12s" },
  { x: "30%", y: "58%", w: "52vw", o: 0.26, mix: "70%", tx: "-10%", ty: "-8%", dur: "52s", d: "-24s" },
];

// When the loading stage hands over to the real one, the veil is already up: don't fade it in twice.
let lastOpen = 0;

export function StageShell({
  variant,
  hue,
  dirty = false,
  top,
  label,
  children,
  overlay,
  footer,
}: {
  variant: StageVariant;
  hue: string;
  /** Something's been typed: ask before leaving. */
  dirty?: boolean;
  /** The middle of the top bar (the progress rail). */
  top?: ReactNode;
  label: string;
  children: ReactNode;
  /** Pieces that sit above the body (the narrator on phones, the flood, the finale). */
  overlay?: ReactNode;
  /** The bottom bar: Back and Continue. */
  footer?: ReactNode;
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  // The spotlight's position goes on the spotlight alone, once a frame (2026-12-09): set on the
  // stage, every element inside it had its style worked out again on each pointer move.
  const spot = useRef<HTMLDivElement>(null);
  const spotAt = useRef({ x: 0, y: 0, frame: 0 });
  const [leaving, setLeaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const closeRef = useMagnet(5);

  useLayoutEffect(() => {
    const now = performance.now();
    if (now - lastOpen < 1500) root.current?.setAttribute("data-instant", "");
    lastOpen = now;
    return () => {
      lastOpen = performance.now();
    };
  }, []);

  // The page behind stays where it is.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, []);

  const leave = () => {
    setAsking(false);
    setLeaving(true);
    window.setTimeout(() => (variant === "modal" ? router.back() : router.push("/tickets")), prefersReducedMotion() ? 0 : 300);
  };
  const close = () => (dirty ? setAsking(true) : leave());

  // Esc leaves (pieces inside that use Esc themselves call preventDefault first).
  const onEsc = useRef(close);
  useEffect(() => {
    onEsc.current = close;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onEsc.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-look="glass"
      data-leaving={leaving || undefined}
      className="stage text-ink"
      style={{ "--stage-hue": hue } as CSSProperties}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const at = spotAt.current;
        at.x = e.clientX;
        at.y = e.clientY;
        if (at.frame) return;
        at.frame = requestAnimationFrame(() => {
          at.frame = 0;
          spot.current?.style.setProperty("--sx", `${at.x}px`);
          spot.current?.style.setProperty("--sy", `${at.y}px`);
        });
      }}
    >
      <div className="stage-veil" aria-hidden="true" />
      <div className="stage-lights" aria-hidden="true">
        {LIGHTS.map((l, i) => (
          <span key={i} style={{ "--x": l.x, "--y": l.y, "--w": l.w, "--o": l.o, "--mix": l.mix, "--tx": l.tx, "--ty": l.ty, "--dur": l.dur, "--d": l.d ?? "0s" } as CSSProperties} />
        ))}
      </div>
      <div ref={spot} className="stage-spot" aria-hidden="true" />
      <div className="stage-grain" aria-hidden="true" />

      <div className="stage-body" id="stage-body">
        <header className="relative z-30 flex shrink-0 items-center gap-4 px-4 pt-3.5 pb-2.5 sm:px-8">
          <span className="flex min-w-0 items-center gap-2.5 text-paper">
            <LogoMark className="h-6 w-auto shrink-0 text-sand-300" aria-hidden="true" />
            <span className="hidden text-[12px] font-semibold tracking-[0.18em] text-on-dark/70 uppercase sm:inline">New ticket</span>
          </span>
          <div className="flex min-w-0 flex-1 justify-center">{top}</div>
          <span className="hidden items-center gap-1.5 text-[11.5px] text-on-dark/55 xl:flex">
            <kbd className="rounded-md bg-paper/10 px-1.5 py-0.5 font-mono text-[10.5px] text-on-dark/80">Esc</kbd> to leave
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label="Leave without logging"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-paper/10 text-paper shadow-[inset_0_0_0_1px_rgb(255_253_249/0.14)] backdrop-blur-md transition-[background-color,transform] hover:rotate-90 hover:bg-paper/20"
          >
            <IconClose size={18} />
          </button>
        </header>
        <div className="relative flex-none lg:min-h-0 lg:flex-1">{children}</div>
        {footer && <div className="sticky bottom-0 z-30 shrink-0 lg:static">{footer}</div>}
      </div>

      {overlay}
      {asking && <LeaveConfirm onStay={() => setAsking(false)} onLeave={leave} />}
    </div>
  );
}

function LeaveConfirm({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => stay.current?.focus(), []);
  return (
    <div
      className="absolute inset-0 z-[70] grid place-items-center bg-[rgb(7_24_20/0.45)] p-6 [animation:stage-veil-in_.25s_var(--ease-soft)_both]"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onStay();
        }
      }}
    >
      <div role="alertdialog" aria-labelledby="leave-title" className="glass w-full max-w-sm p-6 [animation:pop-in_.4s_var(--ease-soft)_both]">
        <p id="leave-title" className="font-display text-[22px] leading-tight text-ink">
          Leave without logging it?
        </p>
        <p className="mt-1.5 text-[13.5px] text-ink-3">What you&rsquo;ve typed and picked here goes with it.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onLeave} className="h-10 rounded-xl px-4 text-[13.5px] font-semibold text-breach hover:bg-breach/10">
            Leave
          </button>
          <button ref={stay} type="button" onClick={onStay} className="h-10 rounded-xl bg-forest-700 px-4 text-[13.5px] font-semibold text-paper hover:bg-forest-800">
            Keep going
          </button>
        </div>
      </div>
    </div>
  );
}

/** While the stage loads: the veil comes up at once, and Snag AI opens the desks. */
export function StageLoading({ variant = "modal" }: { variant?: StageVariant }) {
  return (
    <StageShell variant={variant} hue="#1a4f43" label="Opening a new ticket">
      <div className="grid min-h-[70dvh] place-items-center">
        <div className="flex flex-col items-center gap-4 text-on-dark/80">
          <span className="grid size-16 place-items-center rounded-[20px] shadow-[0_20px_50px_-20px_rgb(75_63_209/0.9)]" style={{ background: SNAG_AI.bg, color: SNAG_AI.fg }}>
            <AiMark size={38} thinking node={SNAG_AI.node} />
          </span>
          <p className="text-[14px] tracking-wide">Opening the desks…</p>
        </div>
      </div>
    </StageShell>
  );
}
