"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { monogramOf } from "@/lib/client-types";

/*
 * Small glass pieces for Clients (2026-12-07): the panel every section of a
 * profile sits in, the quiet buttons inside them, tinted tags and the kit
 * monogram. Rounded, frosted, mostly paper so the words stay easy to read;
 * nothing ends in "…" (names and details wrap).
 */

/** A frosted section: a display title, a quiet count beside it, an action on the right. */
export function Section({
  id,
  title,
  meta,
  action,
  children,
  index = 0,
  className,
  bodyClassName,
}: {
  id: string;
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  index?: number;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className={cn("glass rise rounded-[28px]", className)} style={{ "--i": index } as CSSProperties}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 pt-5 sm:px-6">
        <h3 id={`${id}-title`} className="font-display text-[21px] leading-tight font-[460] tracking-[-0.01em] text-ink">
          {title}
        </h3>
        {meta && <span className="code-tag pt-1 text-[11px] text-ink-3">{meta}</span>}
        {action && <span className="ml-auto">{action}</span>}
      </header>
      <div className={cn("px-5 pt-4 pb-5 sm:px-6 sm:pb-6", bodyClassName)}>{children}</div>
    </section>
  );
}

const SOFT_SIZE = { sm: "h-8 rounded-[10px] px-2.5 text-[12px]", md: "h-9 rounded-xl px-3 text-[12.5px]", lg: "h-10 rounded-xl px-3.5 text-[13px]" } as const;

/** A quiet button on glass: translucent paper that lifts under the pointer. */
export function SoftButton({ onClick, children, label, size = "md", tone = "forest", disabled }: { onClick: () => void; children: ReactNode; label?: string; size?: keyof typeof SOFT_SIZE; tone?: "forest" | "ink"; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "glass-inset lift inline-flex shrink-0 items-center gap-1.5 font-semibold outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)] disabled:opacity-50",
        SOFT_SIZE[size],
        tone === "forest" ? "text-forest-700 hover:text-forest-800" : "text-ink",
      )}
    >
      {children}
    </button>
  );
}

/** A square edit button for a row: round-cornered, lit on hover. */
export function RowEdit({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-8 shrink-0 place-items-center rounded-[10px] text-ink-3 transition-[background-color,color,transform] duration-300 outline-none hover:rotate-6 hover:bg-paper hover:text-forest-700 focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
      {children}
    </button>
  );
}

/** The forest call to action: a lit gradient, a band of light as the pointer arrives. Give it a height, padding, size and radius. */
export const goCls =
  "group relative inline-flex items-center justify-center gap-2 overflow-hidden font-semibold text-paper transition-[translate,filter] duration-300 outline-none hover:-translate-y-0.5 hover:brightness-110 focus-visible:shadow-[0_0_0_3px_rgb(26_79_67/0.3)] active:scale-[0.98] disabled:translate-y-0 disabled:opacity-50";
export const goStyle: CSSProperties = {
  background: "linear-gradient(160deg, color-mix(in oklab, #1a4f43 72%, white), #1a4f43 60%)",
  boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.3), 0 16px 30px -16px #1a4f43",
};

/** A small tag tinted in its own colour, with a dot. */
export function ToneTag({ tone, children, className }: { tone: string; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-semibold whitespace-nowrap", className)} style={{ color: tone, background: `color-mix(in oklab, ${tone} 11%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${tone} 22%, transparent)` }}>
      <span className="size-1.5 rounded-full" style={{ background: tone }} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Someone's or something's initials in their kit: a rounded tile, lit from the top. */
export function KitMark({ id, name, size = 44, className }: { id: string; name: string; size?: number; className?: string }) {
  const kit = kitFor(id);
  return (
    <span
      aria-hidden="true"
      className={cn("grid shrink-0 place-items-center font-display font-semibold", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.36),
        borderRadius: Math.round(size * 0.3),
        color: kit.fg,
        background: `linear-gradient(150deg, ${kit.away}, ${kit.bg} 72%)`,
        boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.28), inset 0 -2px 0 rgb(0 0 0 / 0.14), 0 10px 22px -12px ${kit.bg}`,
      }}
    >
      {monogramOf(name)}
    </span>
  );
}

/** A note on glass: a soft tinted band with its colour down the side. */
export function Note({ tone, children, className }: { tone: "risk" | "breach"; children: ReactNode; className?: string }) {
  const c = tone === "risk" ? { bar: "#b45309", bg: "rgb(251 244 225 / 0.85)", fg: "#5c4510" } : { bar: "#b3261e", bg: "rgb(251 233 230 / 0.9)", fg: "#8c1d17" };
  return (
    <p className={cn("rounded-xl px-3.5 py-2.5 text-[13px] leading-snug", className)} style={{ background: c.bg, color: c.fg, boxShadow: `inset 3px 0 0 ${c.bar}, 0 0 0 1px color-mix(in oklab, ${c.bar} 14%, transparent)` }}>
      {children}
    </p>
  );
}
