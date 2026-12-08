import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { deskMeta, statusMeta, type Desk, type Level, type Priority, type TicketStatus } from "@/lib/mock-data";
import {
  IconHardHat,
  IconHeadset,
  IconMerge,
  IconNavigate,
  IconPin,
  IconTerminal,
  IconTimer,
  StatusDone,
  StatusNew,
  StatusProgress,
  StatusThirdParty,
  StatusWaiting,
  type IconProps,
} from "@/components/icons";

/* ── Avatar: a square tile, never a circle ─────────────────── */

export { Avatar } from "./avatar";

/* ── Desk identity ──────────────────────────────────────────── */

export const deskIcons: Record<Desk, (p: IconProps) => ReactNode> = {
  support: IconHeadset,
  field: IconHardHat,
  dev: IconTerminal,
};

/** A square swatch carries the identity; the text stays in ink. */
export function DeskSwatch({ desk, size = 8 }: { desk: Desk; size?: number }) {
  return <span className="inline-block shrink-0" style={{ width: size, height: size, background: deskMeta[desk].color }} aria-hidden="true" />;
}

export function DeskTag({ desk, className }: { desk: Desk; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-ink-2", className)}>
      <DeskSwatch desk={desk} />
      {deskMeta[desk].label}
    </span>
  );
}

export function DeskBadge({ desk, size = 36 }: { desk: Desk; size?: number }) {
  const Icon = deskIcons[desk];
  const color = deskMeta[desk].color;
  return (
    <span
      className="desk-badge grid place-items-center"
      style={{
        width: size,
        height: size,
        color,
        background: `color-mix(in oklab, ${color} 11%, var(--color-paper))`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 24%, transparent), inset 0 -2px 0 ${color}`,
      }}
    >
      <Icon size={Math.round(size * 0.56)} />
    </span>
  );
}

/* ── Priority: a little thermometer, cool to hot ──────────── */

const LEVELS: Record<Level, { label: string; heat: number; tone: string }> = {
  immediate: { label: "Immediate", heat: 5, tone: "#b3261e" },
  urgent: { label: "Urgent", heat: 4, tone: "#c2410c" },
  high: { label: "High", heat: 3, tone: "#b45309" },
  medium: { label: "Medium", heat: 2, tone: "#1f7a4d" },
  low: { label: "Low", heat: 1, tone: "#2f5d8a" },
};
// The old three-step priorities, on the same scale (P1 hottest).
const FROM_P: Record<Priority, Level> = { 1: "urgent", 2: "high", 3: "medium" };

/** A square bulb in the priority's colour and a tube filled 1/5 (Low) to 5/5 (Immediate). The same as the phone's. */
export function Thermo({ level, size = 15, track = "var(--color-sand-400)" }: { level: Level; size?: number; track?: string }) {
  const l = LEVELS[level];
  const h = 9 * (l.heat / 5);
  return (
    <svg width={Math.round(size * 0.66)} height={size} viewBox="0 0 10 16" aria-hidden="true" className="shrink-0">
      <rect x={3} y={0.75} width={4} height={10.5} fill="none" stroke={track} strokeWidth={1.5} />
      <rect x={4.25} y={10.5 - h} width={1.5} height={h} fill={l.tone} />
      <rect x={0.75} y={10} width={8.5} height={5.25} fill={l.tone} />
    </svg>
  );
}

export function PriorityMark({ priority, level, showLabel = true }: { priority: Priority; level?: Level; showLabel?: boolean }) {
  const key = level ?? FROM_P[priority] ?? "medium";
  const l = LEVELS[key];
  return (
    <span className="inline-flex items-center gap-1.5" title={`Priority ${l.label}`}>
      <Thermo level={key} />
      {showLabel ? (
        <span className="code-tag text-[10px] font-semibold uppercase" style={{ color: l.tone }}>
          {level ? l.label : `P${priority}`}
        </span>
      ) : (
        <span className="sr-only">Priority {l.label}</span>
      )}
    </span>
  );
}

/* ── Tag: a sharp printed label. Never a pill. ─────────────── */

const tagTones = {
  neutral: "border-sand-300 bg-sand-50 text-ink-2",
  ok: "border-forest-200 bg-forest-50 text-forest-800",
  risk: "border-[#ecc9a6] bg-[#fbf0e4] text-[#8a3f06]",
  breach: "border-[#efc2bb] bg-[#fbe9e6] text-breach",
  ghost: "border-sand-300 bg-transparent text-ink-3",
} as const;

export function Tag({
  icon,
  children,
  tone = "neutral",
  className,
}: {
  icon?: ReactNode;
  children: ReactNode;
  tone?: keyof typeof tagTones;
  className?: string;
}) {
  return (
    <span className={cn("tag print-label inline-flex h-6 shrink-0 items-center gap-1.5 border px-1.5 whitespace-nowrap", tagTones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/* ── Status: square glyph + printed label, always both ─────── */

const statusGlyph: Record<TicketStatus, { Icon: (p: IconProps) => ReactNode; className: string; tone: keyof typeof tagTones }> = {
  new: { Icon: StatusNew, className: "text-ink-3", tone: "neutral" },
  in_progress: { Icon: StatusProgress, className: "text-forest-600", tone: "neutral" },
  waiting: { Icon: StatusWaiting, className: "text-sand-600", tone: "neutral" },
  third_party: { Icon: StatusThirdParty, className: "text-desk-dev", tone: "neutral" },
  en_route: { Icon: IconNavigate, className: "text-forest-600", tone: "neutral" },
  on_site: { Icon: IconPin, className: "text-forest-700", tone: "neutral" },
  in_review: { Icon: IconMerge, className: "text-ink-2", tone: "neutral" },
  released: { Icon: StatusDone, className: "text-ok", tone: "ok" },
  done: { Icon: StatusDone, className: "text-ok", tone: "ok" },
};

export function StatusChip({ status }: { status: TicketStatus }) {
  const { Icon, className, tone } = statusGlyph[status];
  return (
    <Tag tone={tone} icon={<Icon size={14} className={className} />}>
      {statusMeta[status].label}
    </Tag>
  );
}

/* ── SLA ───────────────────────────────────────────────────── */

export function formatMinutes(min: number) {
  const m = Math.abs(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/** Printed-ticket time: h:mm under a day ("0:41", "21:50"), then days and hours ("1D 6H"). */
export function formatClock(min: number) {
  const m = Math.abs(min);
  if (m >= 1440) return `${Math.floor(m / 1440)}D ${Math.floor((m % 1440) / 60)}H`;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

export function slaState(left: number, total: number): "ok" | "risk" | "breach" {
  if (left < 0) return "breach";
  if (left <= 90 || left / total < 0.25) return "risk";
  return "ok";
}

export function SlaChip({ left, total }: { left: number; total: number }) {
  const state = slaState(left, total);
  return (
    <Tag
      tone={state === "ok" ? "neutral" : state}
      icon={
        <span className="relative grid place-items-center">
          {state === "risk" && <span className="pulse-risk absolute size-2" aria-hidden="true" />}
          <IconTimer size={14} />
        </span>
      }
    >
      <span aria-hidden="true">
        {formatClock(left)} {state === "breach" ? "over" : "left"}
      </span>
      <span className="sr-only">
        {formatMinutes(left)} {state === "breach" ? "past" : "left on"} SLA
      </span>
    </Tag>
  );
}

/* ── Keyboard hint ─────────────────────────────────────────── */

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="code-tag inline-grid h-5 min-w-5 place-items-center border border-sand-300 bg-paper px-1 text-[10px] text-ink-3 shadow-[inset_0_-1px_0_var(--color-sand-300)]">
      {children}
    </kbd>
  );
}
