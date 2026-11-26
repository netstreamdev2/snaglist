import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Every dashboard card: a sharp paper surface with a hairline under
 * its header. The header keeps a minimum height so cards side by side
 * line up (88px on phones, where the subtitle may wrap; 76px from `sm`).
 */
export function Card({
  title,
  subtitle,
  action,
  children,
  className,
  index = 0,
  id,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  index?: number;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section aria-labelledby={headingId} className={cn("paper-edge rise", className)} style={{ "--i": index } as React.CSSProperties}>
      <div className="bg-paper">
        <header className="flex min-h-[88px] items-center justify-between gap-4 border-b border-sand-300/70 px-5 py-3 sm:min-h-[76px] sm:px-6">
          <div className="min-w-0">
            <h2 id={headingId} className="font-display text-[21px] leading-tight font-[460] text-ink">
              {title}
            </h2>
            {subtitle && <p className="mt-1 line-clamp-2 text-[13px] text-ink-3 sm:truncate">{subtitle}</p>}
          </div>
          {action}
        </header>
        <div className="p-5 pt-6 sm:p-6">{children}</div>
      </div>
    </section>
  );
}

/** Tooltip shell shared by every chart: value first, label second. Sharp. */
export function TipBox({ children, className, style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      role="presentation"
      className={cn(
        "pointer-events-none absolute z-20 min-w-[150px] border-l-2 border-sand-400 bg-forest-950/95 px-3 py-2.5 text-[12px] text-on-dark shadow-[0_12px_32px_-8px_rgb(10_33_28/0.55)] backdrop-blur",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

/** Segmented control for card actions (e.g. Chart / Table). Sharp, joined. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: ReactNode }[];
  label: string;
}) {
  return (
    <div className="flex border border-sand-300" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cn(
            "flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition not-first:border-l not-first:border-sand-300",
            value === o.value ? "bg-forest-900 text-paper" : "bg-paper text-ink-3 hover:text-ink",
          )}
        >
          {o.icon}
          <span className="hidden sm:inline">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
