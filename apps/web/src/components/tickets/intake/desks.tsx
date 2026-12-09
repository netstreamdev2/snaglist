"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/motion";
import { IconArrowRight, IconHardHat, IconHeadset, IconTerminal, type IconProps } from "@/components/icons";
import type { Desk } from "@/lib/ticket-intake";
import { burst, burstFrom } from "./fx";

/*
 * Which desk is it for? The first scene on the stage: a big question and
 * three portals, one per desk, each with a little scene in the desk's
 * colour. Under the pointer a portal leans toward it, a band of light
 * crosses it, its scene comes alive, the other two step back into the
 * blur, and the whole room takes the desk's colour. Picking one bursts
 * where you clicked, the others fall away, and the portal floods the
 * screen in its colour: "Field desk". Then the form comes in behind.
 * Keys 1, 2 and 3 pick too. Every scene's still frame is the whole
 * picture, so reduced motion loses nothing.
 */

export const DESK_LOOK: Record<Desk, { label: string; hint: string; hue: string; icon: (p: IconProps) => ReactNode; examples: string[] }> = {
  support: { label: "Support", hint: "A customer called in", hue: "#0d7a57", icon: IconHeadset, examples: ["Can't log in", "Email", "Printing", "Software"] },
  field: { label: "Field", hint: "Someone needs to go on site", hue: "#b8873a", icon: IconHardHat, examples: ["No internet", "Router", "Cellphone", "CCTV"] },
  dev: { label: "Dev", hint: "A bug in our software", hue: "#5b6db5", icon: IconTerminal, examples: ["Bug", "Crash", "Wrong data", "Feature"] },
};

const ORDER: Desk[] = ["support", "field", "dev"];
const QUESTION = ["Which", "desk", "is", "it", "for?"];

export function DeskPortals({ onPick, onHover, open, desks = ORDER }: { onPick: (d: Desk, from: DOMRect) => void; onHover: (d: Desk | null) => void; open: Record<Desk, number>; desks?: Desk[] }) {
  const order = useMemo(() => ORDER.filter((d) => desks.includes(d)), [desks]);
  const [chosen, setChosen] = useState<Desk | null>(null);
  // The scenes play for a moment when the stage opens, then wait for the pointer.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setIntro(false), 3000);
    return () => window.clearTimeout(t);
  }, []);
  const cards = useRef<Record<Desk, HTMLButtonElement | null>>({ support: null, field: null, dev: null });

  const pick = (d: Desk, at?: { x: number; y: number }) => {
    const el = cards.current[d];
    if (chosen || !el) return;
    if (at) burst(at.x, at.y, DESK_LOOK[d].hue, 16);
    else burstFrom(el, DESK_LOOK[d].hue, 16);
    setChosen(d);
    onPick(d, el.getBoundingClientRect());
  };

  // 1, 2, 3 pick a desk.
  const keyPick = useRef(pick);
  useEffect(() => {
    keyPick.current = pick;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName))) return;
      const d = order[Number(e.key) - 1];
      if (!d) return;
      e.preventDefault();
      keyPick.current(d);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order]);

  return (
    <section aria-labelledby="desk-question" className="mx-auto flex w-full max-w-[1180px] flex-col justify-center px-5 pt-2 pb-10 sm:px-8 lg:h-full lg:pb-6" data-intro={intro || undefined}>
      <header className="text-center">
        <h1 id="desk-question" className="font-display text-[clamp(34px,min(6.2vw,7.4vh),76px)] leading-[0.98] font-[420] tracking-[-0.02em] text-paper">
          {/* Each word rises out of its own box; the spaces sit between the boxes (a space at the end of one would vanish). */}
          {QUESTION.map((w, i) => (
            <Fragment key={i}>
              <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                <span className={cn("word-in", w === "desk" && "display-italic text-sand-300")} style={{ "--i": i, "--d": "0.12s" } as CSSProperties}>
                  {w}
                </span>
              </span>
              {i < QUESTION.length - 1 && " "}
            </Fragment>
          ))}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-[15px] text-on-dark/70 [animation:rise_.7s_var(--ease-soft)_.55s_both]">
          Pick one and Snag AI follows you in.{" "}
          <span className="hidden sm:inline">
            Or press{" "}
            {order.map((d, i) => (
              <Fragment key={d}>
                {i > 0 && " "}
                <Key>{String(i + 1)}</Key>
              </Fragment>
            ))}
          </span>
        </p>
      </header>

      <div role="radiogroup" aria-label="Desk" className={cn("portals mt-[clamp(20px,4.5vh,52px)] grid gap-6 md:gap-7", order.length === 3 ? "md:grid-cols-3" : order.length === 2 ? "mx-auto w-full max-w-4xl md:grid-cols-2" : "mx-auto w-full max-w-md")}>
        {order.map((d, i) => {
          const look = DESK_LOOK[d];
          return (
            <div key={d} className="portal-wrap" style={{ "--i": i, "--hue": look.hue } as CSSProperties}>
              <Portal
                desk={d}
                n={i + 1}
                open={open[d]}
                state={chosen === null ? "idle" : chosen === d ? "chosen" : "away"}
                cardRef={(el) => {
                  cards.current[d] = el;
                }}
                onPick={(at) => pick(d, at)}
                onHover={(on) => onHover(on ? d : null)}
              />
              <span className="portal-floor" aria-hidden="true" />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="mx-0.5 rounded-md bg-paper/15 px-1.5 py-0.5 font-mono text-[11px] text-on-dark/85 shadow-[inset_0_-1px_0_rgb(255_253_249/0.12)]">{children}</kbd>;
}

function Portal({
  desk,
  n,
  open,
  state,
  cardRef,
  onPick,
  onHover,
}: {
  desk: Desk;
  n: number;
  open: number;
  state: "idle" | "chosen" | "away";
  cardRef: (el: HTMLButtonElement | null) => void;
  onPick: (at?: { x: number; y: number }) => void;
  onHover: (on: boolean) => void;
}) {
  const look = DESK_LOOK[desk];
  const Icon = look.icon;
  const ref = useRef<HTMLButtonElement | null>(null);
  // Once a frame with the latest pointer (2026-12-09), not on every move.
  const leanAt = useRef({ x: 0, y: 0, frame: 0 });
  const lean = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const at = leanAt.current;
    at.x = e.clientX;
    at.y = e.clientY;
    if (at.frame) return;
    at.frame = requestAnimationFrame(() => {
      at.frame = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (at.x - r.left) / r.width - 0.5;
      const y = (at.y - r.top) / r.height - 0.5;
      el.style.setProperty("--rx", `${(-y * 9).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(x * 12).toFixed(2)}deg`);
      el.style.setProperty("--mx", `${at.x - r.left}px`);
      el.style.setProperty("--my", `${at.y - r.top}px`);
    });
  };
  return (
    <button
      ref={(el) => {
        ref.current = el;
        cardRef(el);
      }}
      type="button"
      role="radio"
      aria-checked={state === "chosen"}
      aria-keyshortcuts={String(n)}
      onClick={(e) => onPick(e.detail ? { x: e.clientX, y: e.clientY } : undefined)}
      onPointerMove={lean}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => {
        ref.current?.style.setProperty("--rx", "0deg");
        ref.current?.style.setProperty("--ry", "0deg");
        onHover(false);
      }}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      data-away={state === "away" || undefined}
      className={cn("portal glass group relative flex w-full flex-col overflow-hidden rounded-[28px] text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-4", state === "chosen" && "opacity-0")}
      style={{ outlineColor: look.hue } as CSSProperties}
    >
      {/* The scene, in the desk's colour */}
      <div className="relative h-[clamp(92px,17vh,176px)] overflow-hidden" style={{ background: `radial-gradient(120% 130% at 20% 0%, color-mix(in oklab, ${look.hue} 22%, white), color-mix(in oklab, ${look.hue} 7%, transparent) 72%)` }}>
        <Scene desk={desk} hue={look.hue} />
        <span className="absolute top-3.5 right-3.5 grid h-7 min-w-7 place-items-center rounded-lg bg-paper/85 px-2 font-mono text-[12px] font-semibold text-ink-2 shadow-[0_0_0_1px_rgb(16_36_31/0.08)]" aria-hidden="true">
          {n}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5 [@media(min-height:860px)]:p-6">
        <div className="flex items-center gap-3.5">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-[16px] text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.3)] transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-6"
            style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${look.hue} 72%, white), ${look.hue})`, boxShadow: `0 12px 26px -12px ${look.hue}` }}
          >
            <Icon size={24} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-display block text-[30px] leading-none font-[460] text-ink">{look.label}</span>
            <span className="mt-1.5 block text-[13.5px] text-ink-3">{look.hint}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5 [@media(max-height:720px)]:hidden">
          {look.examples.map((x) => (
            <span key={x} className="rounded-lg px-2 py-0.5 text-[12px] font-medium" style={{ background: `color-mix(in oklab, ${look.hue} 11%, transparent)`, color: `color-mix(in oklab, ${look.hue} 78%, black)` }}>
              {x}
            </span>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between pt-2 text-[13px]">
          <span className="text-ink-3">{open ? `${open} open on this desk` : "Nothing open on this desk"}</span>
          <span className="flex items-center gap-1 font-semibold transition-[gap] duration-300 group-hover:gap-2.5" style={{ color: look.hue }}>
            Start
            <IconArrowRight size={16} />
          </span>
        </div>
      </div>
      <span className="shine" aria-hidden="true" />
    </button>
  );
}

/**
 * Picking a desk: the portal grows from where it stood to fill the screen in
 * the desk's colour, says which desk you're on, and lifts away to show the
 * first step. `onCovered` fires once the screen is covered (swap what's
 * behind then), `onDone` when it's gone.
 */
export function DeskFlood({ desk, from, onCovered, onDone }: { desk: Desk; from: DOMRect | null; onCovered: () => void; onDone: () => void }) {
  const look = DESK_LOOK[desk];
  const Icon = look.icon;
  const panel = useRef<HTMLDivElement>(null);
  const done = useRef({ onCovered, onDone });
  useEffect(() => {
    done.current = { onCovered, onDone };
  });

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      const t = window.setTimeout(() => {
        done.current.onCovered();
        done.current.onDone();
      }, 0);
      return () => window.clearTimeout(t);
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Opened straight into a desk there's no card to grow from: the colour is already there.
    const grow = from
      ? el.animate([{ clipPath: `inset(${from.top}px ${w - from.right}px ${h - from.bottom}px ${from.left}px round 28px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], {
          duration: 700,
          easing: "cubic-bezier(0.7, 0, 0.2, 1)",
          fill: "forwards",
        })
      : null;
    const covered = window.setTimeout(() => done.current.onCovered(), from ? 720 : 0);
    const fade = el.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.04)" }], { duration: 560, delay: from ? 1250 : 1050, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
    fade.onfinish = () => done.current.onDone();
    return () => {
      window.clearTimeout(covered);
      grow?.cancel();
      fade.cancel();
    };
  }, [from]);

  return (
    <div
      ref={panel}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[66] grid place-items-center text-paper"
      style={{ background: `radial-gradient(120% 100% at 50% 28%, color-mix(in oklab, ${look.hue} 78%, white), ${look.hue} 52%, color-mix(in oklab, ${look.hue} 55%, black))` }}
    >
      <div className="flex flex-col items-center gap-5 px-6 text-center">
        <span className="grid size-24 place-items-center rounded-[30px] bg-paper/15 shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_30px_60px_-30px_rgb(0_0_0/0.5)] [animation:pop-in_.6s_var(--ease-soft)_.3s_both]">
          <Icon size={50} />
        </span>
        <p className="font-display text-[clamp(40px,5vw,60px)] leading-none font-[440]">
          <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
            <span className="word-in" style={{ "--d": "0.42s" } as CSSProperties}>
              {look.label} <span className="display-italic">desk</span>
            </span>
          </span>
        </p>
        <p className="text-[16px] text-paper/80 [animation:rise_.6s_var(--ease-soft)_.62s_both]">{look.hint}. Tell me what&rsquo;s wrong.</p>
      </div>
    </div>
  );
}

/* ── The scenes: 300 × 150, stroked like our icons ── */

export function Scene({ desk, hue }: { desk: Desk; hue: string }) {
  const common = { width: "100%", height: "100%", viewBox: "0 0 300 150", preserveAspectRatio: "xMidYMid meet", "aria-hidden": true, fill: "none", stroke: hue, strokeWidth: 2, strokeLinecap: "square" as const, strokeLinejoin: "miter" as const };
  if (desk === "support") return <SupportScene {...common} hue={hue} />;
  if (desk === "field") return <FieldScene {...common} hue={hue} />;
  return <DevScene {...common} hue={hue} />;
}

type SceneProps = React.SVGProps<SVGSVGElement> & { hue: string };

/** A headset sending calls out: rings ripple from it, two call bubbles float. */
function SupportScene({ hue, ...svg }: SceneProps) {
  return (
    <svg {...svg}>
      {/* Ripples: every frame of the loop is a fine still picture */}
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={150} cy={80} r={50} className="scene-move" style={{ transformOrigin: "150px 80px", transformBox: "view-box", animation: `wave-out 2.7s ease-out ${-i * 0.9}s infinite` } as CSSProperties} />
      ))}
      {/* The headset */}
      <g strokeWidth={2.4}>
        <path d="M126 86v-12a24 24 0 0 1 48 0v12" />
        <rect x={118} y={82} width={14} height={22} fill="white" />
        <rect x={168} y={82} width={14} height={22} fill="white" />
        <path d="M175 104v6h-16" />
        <rect x={150} y={106} width={10} height={8} fill={hue} stroke="none" />
      </g>
      {/* Call bubbles */}
      <g className="scene-move" style={{ animation: "float-y 3s ease-in-out infinite" }}>
        <path d="M52 40h54v26H66l-10 8v-8h-4z" fill="white" />
        <path d="M62 50h34M62 57h22" strokeOpacity={0.5} />
      </g>
      <g className="scene-move" style={{ animation: "float-y 3.4s ease-in-out -1.2s infinite" }}>
        <path d="M196 30h56v26h-4v8l-10-8h-42z" fill="white" />
        <path d="M206 40h36M206 47h20" strokeOpacity={0.5} />
        <rect x={244} y={22} width={8} height={8} fill={hue} stroke="none" />
      </g>
    </svg>
  );
}

/** A van on its way to a client's pin: the road runs under it, the van hums. */
function FieldScene({ hue, ...svg }: SceneProps) {
  return (
    <svg {...svg}>
      {/* Hills */}
      <path d="M0 104l40-16 34 10 46-22 52 20 40-12 46 14 42-10v72H0z" fill={hue} fillOpacity={0.07} stroke="none" />
      {/* Road */}
      <path d="M0 118h300" strokeOpacity={0.35} />
      <path d="M0 132h300" strokeOpacity={0.35} />
      <path d="M-28 125h356" strokeDasharray="12 16" strokeOpacity={0.7} className="scene-move" style={{ animation: "road-run .6s linear infinite" }} />
      {/* The pin at the client's site */}
      <g className="scene-move" style={{ animation: "float-y 2.2s ease-in-out infinite" }}>
        <path d="M232 52a16 16 0 0 1 32 0c0 13-16 30-16 30s-16-17-16-30z" fill="white" strokeWidth={2.4} />
        <rect x={244} y={48} width={8} height={8} fill={hue} stroke="none" />
      </g>
      <path d="M240 112h16" strokeOpacity={0.4} />
      {/* Speed lines behind the van */}
      {[0, 1].map((i) => (
        <path key={i} d={i ? "M66 110h16" : "M74 100h10"} strokeOpacity={0.5} className="scene-move" style={{ animation: `speed-line .8s linear ${-i * 0.4}s infinite` }} />
      ))}
      {/* The van */}
      <g className="scene-move" style={{ animation: "van-bob .5s ease-in-out infinite" }} strokeWidth={2.4}>
        <path d="M92 92h52l18 14v14H92z" fill="white" />
        <path d="M144 92v14h18" />
        <rect x={100} y={98} width={30} height={9} fill={hue} fillOpacity={0.18} stroke="none" />
        <rect x={102} y={116} width={10} height={10} fill="white" />
        <rect x={140} y={116} width={10} height={10} fill="white" />
      </g>
    </svg>
  );
}

/** A terminal where code writes itself, a caret blinks, and a bug gets caught. */
function DevScene({ hue, ...svg }: SceneProps) {
  const lines = [
    { x: 86, w: 64, d: 0 },
    { x: 98, w: 92, d: 0.25 },
    { x: 98, w: 48, d: 0.5 },
    { x: 110, w: 76, d: 0.75 },
    { x: 86, w: 30, d: 1 },
  ];
  return (
    <svg {...svg}>
      <rect x={70} y={24} width={160} height={104} fill="white" strokeWidth={2.4} />
      <path d="M70 40h160" strokeOpacity={0.4} />
      <rect x={78} y={30} width={5} height={5} fill={hue} stroke="none" />
      <rect x={87} y={30} width={5} height={5} fill={hue} fillOpacity={0.45} stroke="none" />
      <rect x={96} y={30} width={5} height={5} fill={hue} fillOpacity={0.2} stroke="none" />
      {lines.map((l, i) => (
        <path
          key={i}
          d={`M${l.x} ${54 + i * 13}h${l.w}`}
          pathLength={1}
          strokeOpacity={i === 2 ? 1 : 0.55}
          className="scene-move"
          style={{ strokeDasharray: 1, animation: `code-line 3.2s var(--ease-soft) ${l.d}s infinite` } as CSSProperties}
        />
      ))}
      <rect x={120} y={102} width={3} height={11} fill={hue} stroke="none" className="scene-move" style={{ animation: "caret .9s steps(1) infinite" }} />
      {/* The bug, caught */}
      <g className="scene-move" style={{ animation: "float-y 2.6s ease-in-out infinite" }} strokeWidth={2}>
        <rect x={236} y={70} width={20} height={24} fill="white" />
        <path d="M246 70v24M236 78h-6M236 86h-6M256 78h6M256 86h6M240 70l-4-6M252 70l4-6" />
        <path d="M262 98l8 8M270 98l-8 8" stroke={hue} strokeWidth={2.4} />
      </g>
    </svg>
  );
}
