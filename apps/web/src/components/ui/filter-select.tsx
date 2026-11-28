"use client";

import { cn } from "@/lib/cn";
import { IconChevronDown } from "@/components/icons";

/** A sharp native select with its label inside. Turns forest when set away from its default. */
export function FilterSelect<T extends string>({
  label,
  value,
  fallback,
  options,
  onChange,
}: {
  label: string;
  value: T;
  fallback: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const active = value !== fallback;
  return (
    <label
      className={cn(
        "relative flex h-10 shrink-0 items-center border pr-8 text-[13px] transition-colors focus-within:border-forest-700",
        active ? "border-forest-700 bg-forest-50" : "border-sand-300 bg-paper hover:border-sand-500",
      )}
    >
      <span className="pr-1.5 pl-3 text-ink-3">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="h-full cursor-pointer appearance-none bg-transparent font-medium text-ink outline-none">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <IconChevronDown size={14} className="pointer-events-none absolute right-2.5 text-ink-3" />
    </label>
  );
}
