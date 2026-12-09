"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { deskMeta, type Desk } from "@/lib/mock-data";

/*
 * The Overview's glass pieces (2026-12-05). Forest and sand stay home; on
 * top of them, things that aren't people get colours of their own too, so
 * the page reads at a glance: each desk keeps its colour, each headline
 * figure wears a hue from the kit palette. People keep their own kit
 * (kitFor), never one of these.
 */
export const HUE = {
  harbour: "#2f5d8a",
  brick: "#b4461f",
  ochre: "#b7791f",
  teal: "#0f6e6e",
  plum: "#5b3a73",
  olive: "#5c6b2a",
  claret: "#8a3243",
  forest: "#1a4f43",
  violet: "#4b3fd1",
} as const;

export const deskHue: Record<Desk, string> = { support: "#0d7a57", field: "#b8873a", dev: "#5b6db5" };

/** Follows the pointer and tells the glass under it where to put its light (--mx / --my). */
export function SheenRoot({ children, className }: { children: ReactNode; className?: string }) {
  // At most once a frame (2026-12-09: a pointer fires far more often than the screen draws).
  const pending = useRef<{ el: HTMLElement; x: number; y: number } | null>(null);
  const frame = useRef(0);
  return (
    <div
      className={className}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const el = (e.target as HTMLElement).closest<HTMLElement>(".glass");
        if (!el) return;
        pending.current = { el, x: e.clientX, y: e.clientY };
        if (frame.current) return;
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          const p = pending.current;
          if (!p) return;
          const r = p.el.getBoundingClientRect();
          p.el.style.setProperty("--mx", `${p.x - r.left}px`);
          p.el.style.setProperty("--my", `${p.y - r.top}px`);
        });
      }}
    >
      {children}
    </div>
  );
}

/** A frosted panel with a title row. `rise` brings it in with the page. */
export function GlassCard({
  title,
  subtitle,
  action,
  icon,
  children,
  className,
  bodyClassName,
  index = 0,
  id,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  index?: number;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section aria-labelledby={headingId} className={cn("glass rise", className)} style={{ "--i": index } as CSSProperties}>
      <header className="flex items-center gap-3 px-5 pt-5 sm:px-6">
        {icon}
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="font-display text-[19px] leading-tight font-[480] text-ink">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className={cn("p-5 sm:p-6", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Our icon on glass: a tilted tile in `hue` glowing through a frosted face. */
export function GlassIcon({ hue, size = 40, children, className }: { hue: string; size?: number; children: ReactNode; className?: string }) {
  return (
    <span className={cn("glass-icon", className)} style={{ "--hue": hue, "--s": `${size}px` } as CSSProperties} aria-hidden="true">
      <span className="face" />
      {children}
    </span>
  );
}

/** A small dot in a desk's colour, rounded now. */
export function DeskDot({ desk, size = 8 }: { desk: Desk; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: deskMeta[desk].color }} aria-hidden="true" />;
}

/** Tooltip for charts: deep forest glass, value first. */
export function GlassTip({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div role="presentation" className={cn("glass-dark pointer-events-none absolute z-20 min-w-[150px] rounded-xl px-3 py-2.5 text-[12px] text-on-dark", className)} style={style}>
      {children}
    </div>
  );
}

/** Segmented control on glass: the chosen part is a paper lozenge that slides across. `fill` spreads the parts across the width. */
export function GlassSegmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  fill = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: ReactNode; count?: number; dot?: string }[];
  label: string;
  className?: string;
  fill?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrap.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div ref={wrap} className={cn("glass-seg no-scrollbar max-w-full overflow-x-auto", className)} role="group" aria-label={label}>
      {thumb && <span className="glass-seg-thumb" style={{ left: thumb.left, width: thumb.width }} aria-hidden="true" />}
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={on}
            className={cn("relative flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] text-[12.5px] font-medium", fill ? "flex-1 justify-center px-2.5" : "px-3", " whitespace-nowrap transition-colors", on ? "text-ink" : "text-ink-3 hover:text-ink")}
          >
            {o.dot && <span className="size-2 rounded-full" style={{ background: o.dot }} aria-hidden="true" />}
            {o.icon}
            <span className={o.icon && o.count === undefined ? "hidden sm:inline" : undefined}>{o.label}</span>
            {o.count !== undefined && <span className={cn("code-tag text-[10px]", on ? "text-forest-700" : "text-ink-3")}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
