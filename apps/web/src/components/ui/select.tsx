"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { IconChevronDown } from "@/components/icons";

export type SelectOption = { value: string; label: string; description?: string; badge?: ReactNode };

/**
 * Snaglist's dropdown. A sharp trigger; the panel springs open with its
 * options staggering in, and the chosen one gets a pen-drawn tick.
 * Keyboard: ↑ ↓ Home End to move, Enter or Space to choose, Esc to close,
 * letters jump to the first match. Screen readers get a real listbox.
 */
export function Select({
  options,
  value,
  onChange,
  label,
  placeholder = "Choose…",
  name,
  footer,
  disabled,
  className,
  compact,
}: {
  options: SelectOption[];
  value: string | null;
  onChange: (value: string) => void;
  /** Accessible name; also shown above the trigger unless `compact` */
  label: string;
  placeholder?: string;
  /** Adds a hidden input so it works inside a form */
  name?: string;
  /** Extra content under the options, e.g. "Add a title" */
  footer?: (close: () => void) => ReactNode;
  disabled?: boolean;
  className?: string;
  compact?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // The panel lives at the top of the page (a portal), so no card or animation layer can cover it.
  const [pos, setPos] = useState<{ top: number; bottom: number; left: number; width: number; up: boolean } | null>(null);
  const selected = options.find((o) => o.value === value) ?? null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    const onMove = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.focus();
  }, [open]);

  function show() {
    if (disabled) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const r = button.current?.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom;
      setPos({ top: r.top, bottom: r.bottom, left: r.left, width: Math.max(r.width, 240), up: below < 320 && r.top > below });
    }
    setOpen(true);
  }
  function close(refocus = true) {
    setOpen(false);
    if (refocus) button.current?.focus();
  }
  /** For footers: closes without moving focus. */
  const closeQuietly = () => setOpen(false);
  function choose(i: number) {
    const o = options[i];
    if (!o) return;
    onChange(o.value);
    close();
  }

  function onListKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      close(e.key === "Escape");
    } else if (/^[a-z]$/i.test(e.key)) {
      const from = (active + 1) % options.length;
      const order = [...options.slice(from), ...options.slice(0, from)];
      const hit = order.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (hit >= 0) setActive((from + hit) % options.length);
    }
  }

  return (
    <div ref={root} className={cn("relative", className)}>
      {!compact && (
        <span id={`${id}-label`} className="mb-1.5 block text-[13px] font-semibold text-ink">
          {label}
        </span>
      )}
      {name && <input type="hidden" name={name} value={value ?? ""} />}
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={compact ? `${label}: ${selected?.label ?? placeholder}` : undefined}
        aria-labelledby={compact ? undefined : `${id}-label ${id}-value`}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            show();
          }
        }}
        className={cn(
          "group flex w-full items-center gap-2.5 border bg-paper text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          compact ? "h-9 px-2.5" : "min-h-11 px-3 py-2",
          open ? "border-forest-700" : "border-sand-300 hover:border-sand-500",
        )}
      >
        {selected?.badge}
        <span id={`${id}-value`} className="min-w-0 flex-1">
          <span className={cn("block truncate", compact ? "text-[13px] font-medium" : "text-[14px] font-semibold", selected ? "text-ink" : "text-ink-3")}>{selected?.label ?? placeholder}</span>
          {!compact && selected?.description && <span className="block truncate text-xs text-ink-3">{selected.description}</span>}
        </span>
        <IconChevronDown size={16} className={cn("shrink-0 text-ink-3 transition-transform duration-300 ease-soft", open && "rotate-180 text-forest-700")} />
      </button>

      {open &&
        pos &&
        createPortal(
        <div
          ref={panel}
          className="pop-in fixed z-[80] bg-paper shadow-[0_0_0_1px_rgb(16_36_31/0.12),0_22px_44px_-14px_rgb(10_33_28/0.4)] [--d:0s]"
          style={{ left: Math.min(pos.left, window.innerWidth - pos.width - 8), width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top + 6 } : { top: pos.bottom + 6 }) }}
        >
          <ul
            ref={list}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={compact ? undefined : `${id}-label`}
            aria-label={compact ? label : undefined}
            aria-activedescendant={`${id}-opt-${active}`}
            onKeyDown={onListKey}
            className="max-h-72 overflow-y-auto py-1 outline-none"
          >
            {options.map((o, i) => {
              const isSelected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                  className={cn("rise relative flex cursor-pointer items-center gap-2.5 px-3 py-2.5", i === active && "bg-forest-50")}
                  style={{ "--i": i, animationDuration: "0.35s" } as CSSProperties}
                >
                  {i === active && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-forest-700" />}
                  {o.badge}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-ink">{o.label}</span>
                    {o.description && <span className="block text-xs leading-snug text-ink-3">{o.description}</span>}
                  </span>
                  <span className="grid size-5 shrink-0 place-items-center text-forest-700" aria-hidden="true">
                    {isSelected && (
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="square">
                        <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="draw [--dur:0.3s]" />
                      </svg>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {footer && <div className="border-t border-sand-300">{footer(closeQuietly)}</div>}
        </div>,
        document.body,
      )}
    </div>
  );
}
