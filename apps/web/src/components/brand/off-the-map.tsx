"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import { AnimatedLogo } from "@/components/brand/animated-logo";
import { IconArrowRight, IconSearch } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";

/*
 * The console's 404: "off the map". A schematic map drifts behind; 404
 * rolls in on the counter; a square pin drops where the page should be,
 * and a search frame keeps widening from it, finding nothing. The path
 * you asked for is shown, so a mistyped link is obvious. All our own
 * motion; with reduced motion everything simply shows its last frame.
 */

// A few blocks and streets for the schematic (decoration only: no routes, no distances).
const STREETS = [
  "M-20 120 H 1460",
  "M-20 340 H 1460",
  "M-20 610 H 1460",
  "M180 -20 V 920",
  "M520 -20 V 920",
  "M905 -20 V 920",
  "M1250 -20 V 920",
  "M-20 820 L 640 470 L 1460 250",
];
const BLOCKS: [number, number, number, number][] = [
  [210, 150, 120, 80],
  [560, 160, 150, 70],
  [940, 380, 110, 140],
  [210, 650, 160, 90],
  [1280, 640, 120, 120],
  [600, 650, 90, 130],
];

export function OffTheMap() {
  const path = usePathname();
  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-sand-100 text-ink">
      {/* The schematic map, drifting slowly */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[linear-gradient(var(--color-sand-300)_1px,transparent_1px),linear-gradient(90deg,var(--color-sand-300)_1px,transparent_1px)] bg-[size:56px_56px] opacity-60" />
        <svg className="drift absolute -inset-10 h-[calc(100%+80px)] w-[calc(100%+80px)] [--d:0.4s]" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none">
          {BLOCKS.map(([x, y, w, h], i) => (
            <rect key={i} x={x} y={y} width={w} height={h} className="fill-sand-200" />
          ))}
          {STREETS.map((d, i) => (
            <path key={d} d={d} pathLength={1} className="draw stroke-sand-400" strokeWidth={i === 7 ? 10 : 6} style={{ "--d": `${0.1 + i * 0.08}s`, "--dur": "1.4s" } as CSSProperties} />
          ))}
        </svg>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_45%,transparent_0%,var(--color-sand-100)_72%)]" />
      </div>

      <header className="px-6 pt-6 sm:px-10">
        <Link href="/" aria-label="Snaglist home" className="inline-block text-forest-800">
          <AnimatedLogo className="h-8 w-auto" />
        </Link>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-12 sm:px-10 lg:grid-cols-[1.1fr_0.9fr]">
        <section>
          <p className="eyebrow rise text-ink-3 [--i:1]">Error 404 · page not found</p>
          <p className="rise mt-3 font-mono text-[clamp(96px,16vw,188px)] leading-[1.05] font-medium tracking-[-0.06em] text-forest-800 [--i:2]" aria-hidden="true">
            <Odometer value="404" />
          </p>
          <h1 className="rise mt-2 font-display text-[clamp(34px,5vw,54px)] leading-[1.05] font-[420] [--i:3]">
            This page is{" "}
            <span className="relative inline-block">
              <span className="display-italic text-forest-700">off the map.</span>
              <svg aria-hidden="true" viewBox="0 0 300 14" className="absolute -bottom-2 left-0 h-3 w-full text-forest-600" preserveAspectRatio="none" fill="none">
                <path d="M3 9c60-6 140-8 294-3" pathLength={1} stroke="currentColor" strokeWidth={3} strokeLinecap="square" className="draw" style={{ "--d": "1.1s", "--dur": "0.8s" } as CSSProperties} />
              </svg>
            </span>
          </h1>
          <p className="rise mt-6 max-w-md text-[15.5px] leading-relaxed text-ink-2 [--i:4]">The link may be old, mistyped, or the page has moved. Nothing is broken on your side: pick a way back in.</p>
          {path && (
            <p className="rise mt-4 inline-flex max-w-full items-center gap-2 border border-sand-300 bg-paper px-3 py-2 font-mono text-[12.5px] text-ink-2 [--i:5]">
              <IconSearch size={14} className="shrink-0 text-ink-3" />
              <span className="truncate">{path}</span>
              <span className="shrink-0 text-breach">· no such page</span>
            </p>
          )}
          <div className="rise mt-8 flex flex-wrap gap-2 [--i:6]">
            <Link href="/" className="inline-flex h-12 items-center gap-2 bg-forest-700 px-5 text-[14px] font-semibold text-paper transition hover:bg-forest-800">
              Back to the overview
              <IconArrowRight size={16} />
            </Link>
            <Link href="/tickets" className="inline-flex h-12 items-center border border-sand-400 bg-paper px-5 text-[14px] font-semibold text-ink transition hover:border-forest-700">
              All tickets
            </Link>
            <Link href="/clients" className="inline-flex h-12 items-center border border-sand-400 bg-paper px-5 text-[14px] font-semibold text-ink transition hover:border-forest-700">
              Clients
            </Link>
          </div>
        </section>

        {/* Where the page should have been: a pin, and a search that finds nothing */}
        <section aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-[420px]">
          <div className="absolute inset-0 border border-sand-300 bg-paper/70 shadow-[0_30px_60px_-30px_rgb(10_33_28/0.35)] backdrop-blur-[2px]" />
          <div className="absolute inset-6 bg-[linear-gradient(var(--color-sand-200)_1px,transparent_1px),linear-gradient(90deg,var(--color-sand-200)_1px,transparent_1px)] bg-[size:28px_28px]" />
          {[0, 0.8, 1.6].map((d) => (
            <span key={d} className="absolute top-1/2 left-1/2 size-44 border-2 border-forest-600/60 [animation:scan-out_2.4s_var(--ease-soft)_var(--d)_infinite_both]" style={{ "--d": `${1.4 + d}s` } as CSSProperties} />
          ))}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full">
            <div className="flex flex-col items-center [animation:pin-drop_0.9s_var(--ease-soft)_0.9s_both]">
              <span className="grid size-14 place-items-center bg-forest-800 font-mono text-[15px] font-semibold text-sand-200 shadow-[inset_0_-3px_0_rgb(0_0_0/0.25)]">?</span>
              <span className="h-5 w-[3px] bg-forest-800" />
            </div>
          </div>
          <span className="absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 bg-ink/30" />
          <div className="absolute inset-x-6 bottom-6 flex items-center justify-between border-t border-sand-300 pt-3 font-mono text-[11px] text-ink-3">
            <span>-26.0000, 28.0000</span>
            <span className="text-breach">nothing here</span>
          </div>
        </section>
      </div>
    </main>
  );
}
