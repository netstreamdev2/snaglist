"use client";

import { useRef } from "react";
import { cn } from "@/lib/cn";
import type { Level } from "@/lib/mock-data";

/*
 * Priority as a thermometer (the same as the phone's): a square bulb and a
 * tube with a stop per priority, cool (Low) to hot (Immediate). Click or
 * drag along the tube, or use the arrow keys; the mercury slides and warms.
 * The bulb glows at Immediate (still under reduced motion).
 */
export const PRIORITY_ORDER: Level[] = ["low", "medium", "high", "urgent", "immediate"];
export const PRIORITY_LOOK: Record<Level, { label: string; tone: string }> = {
  low: { label: "Low", tone: "#2f5d8a" },
  medium: { label: "Medium", tone: "#1f7a4d" },
  high: { label: "High", tone: "#b45309" },
  urgent: { label: "Urgent", tone: "#c2410c" },
  immediate: { label: "Immediate", tone: "#b3261e" },
};

export function PriorityPicker({ value, onChange }: { value: Level; onChange: (l: Level) => void }) {
  const tube = useRef<HTMLDivElement>(null);
  const at = PRIORITY_ORDER.indexOf(value);
  const tone = PRIORITY_LOOK[value].tone;
  const fromX = (x: number) => {
    const r = tube.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.max(0, Math.min(4, Math.floor(((x - r.left) / r.width) * 5)));
    if (PRIORITY_ORDER[i] !== value) onChange(PRIORITY_ORDER[i]!);
  };

  return (
    <div className="grid gap-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Priority"
        aria-valuemin={1}
        aria-valuemax={5}
        aria-valuenow={at + 1}
        aria-valuetext={PRIORITY_LOOK[value].label}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(PRIORITY_ORDER[Math.min(4, at + 1)]!);
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(PRIORITY_ORDER[Math.max(0, at - 1)]!);
        }}
        className="flex items-center pl-1 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest-700"
      >
        {/* The bulb */}
        <span className="relative grid size-11 shrink-0 place-items-center rounded-full border-2 border-sand-400 bg-paper p-[3px]">
          <span className="block size-full rounded-full transition-colors duration-300" style={{ background: tone }} />
          {value === "immediate" && <span aria-hidden="true" className="absolute -inset-[6px] rounded-full border-[3px] [animation:pulse-ring_1.4s_ease-out_infinite] motion-reduce:hidden" style={{ borderColor: tone }} />}
        </span>
        {/* The tube */}
        <div
          ref={tube}
          className="relative h-12 flex-1 cursor-pointer touch-none select-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            fromX(e.clientX);
          }}
          onPointerMove={(e) => e.buttons && fromX(e.clientX)}
        >
          <div className="absolute inset-x-0 top-1/2 -ml-[2px] h-6 -translate-y-1/2 rounded-r-full border-2 border-l-0 border-sand-400 bg-sand-50 p-[3px]">
            <div className="h-full rounded-full transition-[width,background-color] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${((at + 0.5) / 5) * 100}%`, background: tone }} />
          </div>
          <div aria-hidden="true" className="absolute inset-x-0 top-0 flex">
            {PRIORITY_ORDER.map((l, i) => (
              <span key={l} className="flex flex-1 justify-center">
                <span className="h-2.5 w-[2px] transition-colors" style={{ background: i <= at ? PRIORITY_LOOK[l].tone : "var(--color-sand-400)" }} />
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex pl-[52px]">
        {PRIORITY_ORDER.map((l) => (
          <button key={l} type="button" onClick={() => onChange(l)} className={cn("flex-1 text-center font-mono text-[10.5px] tracking-wide uppercase transition-colors", l === value ? "font-semibold" : "text-ink-3 hover:text-ink")} style={l === value ? { color: PRIORITY_LOOK[l].tone } : undefined}>
            {PRIORITY_LOOK[l].label}
          </button>
        ))}
      </div>
    </div>
  );
}
