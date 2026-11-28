import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { datePart } from "@/lib/datetime";
import { demoNow } from "@/lib/mock-data";
import type { AssetKind, Health, Tier } from "@/lib/places";
import { IconAlert, IconCable, IconCheck, IconLock, IconPhone, IconPrinter, IconScreen, IconServer, IconSwitch, IconTimer, IconWifi, type IconProps } from "@/components/icons";

export const kindMeta: Record<AssetKind, { label: string; plural: string; Icon: (p: IconProps) => ReactNode }> = {
  phone: { label: "Phone system", plural: "Phones", Icon: IconPhone },
  line: { label: "Line", plural: "Lines", Icon: IconCable },
  network: { label: "Network", plural: "Network", Icon: IconSwitch },
  wifi: { label: "Wi-Fi", plural: "Wi-Fi", Icon: IconWifi },
  server: { label: "Server", plural: "Servers", Icon: IconServer },
  security: { label: "Security", plural: "Security", Icon: IconLock },
  printer: { label: "Printer", plural: "Printers", Icon: IconPrinter },
  av: { label: "Audio-visual", plural: "AV", Icon: IconScreen },
};

export const ASSET_KINDS = Object.keys(kindMeta) as AssetKind[];

const healthLook: Record<Health, { label: string; className: string; Icon: (p: IconProps) => ReactNode }> = {
  ok: { label: "Healthy", className: "border-forest-200 bg-forest-50 text-forest-800", Icon: IconCheck },
  watch: { label: "Keep an eye on", className: "border-[#ecc9a6] bg-[#fbf0e4] text-[#8a3f06]", Icon: IconTimer },
  fault: { label: "Fault", className: "border-[#efc2bb] bg-[#fbe9e6] text-breach", Icon: IconAlert },
};

/** Health is never colour alone: glyph + label, always. */
export function HealthTag({ health, className }: { health: Health; className?: string }) {
  const { label, className: look, Icon } = healthLook[health];
  return (
    <span className={cn("print-label inline-flex h-6 shrink-0 items-center gap-1.5 border px-1.5 whitespace-nowrap", look, className)}>
      <Icon size={13} strokeWidth={2} />
      {label}
    </span>
  );
}

export const healthDot: Record<Health, string> = { ok: "bg-forest-600", watch: "bg-risk", fault: "bg-breach" };

const tierLook: Record<Tier, string> = {
  Gold: "border-[#e2cc8f] bg-[#f6ecd0] text-[#6b5216]",
  Silver: "border-sand-300 bg-sand-100 text-ink-2",
  Bronze: "border-[#e5c4ad] bg-[#f4e4d8] text-[#7a3d20]",
};

export function TierTag({ tier, className }: { tier: Tier; className?: string }) {
  return <span className={cn("print-label inline-flex h-6 shrink-0 items-center border px-1.5", tierLook[tier], className)}>{tier}</span>;
}

/** A client's mark: a sharp forest tile with their initials. */
export function Monogram({ text, size = 40, className }: { text: string; size?: number; className?: string }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center bg-forest-800 font-display font-semibold text-sand-400 shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)]", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}

export function KindTile({ kind, size = 34 }: { kind: AssetKind; size?: number }) {
  const { Icon } = kindMeta[kind];
  return (
    <span className="grid shrink-0 place-items-center bg-sand-100 text-forest-700 shadow-[inset_0_0_0_1px_var(--color-sand-300)]" style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.55)} />
    </span>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2021-03" → "Mar 2021"; "2026-11-21" → "21 Nov 2026"; "—" stays. */
export function formatDay(value: string) {
  if (!/^\d{4}-\d{2}/.test(value)) return value;
  const [y, m, d] = value.split("-");
  const month = MONTHS[Number(m) - 1];
  return d ? `${Number(d)} ${month} ${y}` : `${month} ${y}`;
}

/** Warranty end month is before this month. */
export function warrantyExpired(until: string) {
  return /^\d{4}-\d{2}/.test(until) && until < datePart(demoNow).slice(0, 7);
}
