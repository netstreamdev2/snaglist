"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { IconCheck, IconChevronDown } from "@/components/icons";

/*
 * A filter on glass: the label and the current choice in one button, and
 * our own list under it (never the operating system's): rounded, frosted,
 * the choice ticked, the one under the pointer or the arrow keys lit. It
 * turns forest when set away from its default.
 *
 * The list is drawn in a layer over the page (fixed to the button), so a
 * scrolling row of filters can't clip it; it opens upward when there's no
 * room below. Keys: ↓ / Enter / Space open it; ↑ ↓ Home End move; Enter or
 * Space picks; Esc or Tab closes. Scrolling or resizing closes it. Inside a
 * modal <dialog> (a sheet) the list opens in that dialog, since anything
 * outside it sits under the dialog's top layer. `block` makes it a form
 * field: full width, the choice on the left and the label as its caption.
 * An option's `short` is what the button shows when the full label is long.
 */
export function FilterSelect<T extends string>({
  label,
  value,
  fallback,
  options,
  onChange,
  block = false,
}: {
  label: string;
  value: T;
  fallback: T;
  options: { value: T; label: string; short?: string }[];
  onChange: (v: T) => void;
  block?: boolean;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState<{ left: number; top: number; width: number; up: boolean; host: Element } | null>(null);
  const [active, setActive] = useState(0);
  const changed = value !== fallback;
  const current = options.find((o) => o.value === value) ?? options[0];

  const show = () => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(Math.max(r.width, 210), window.innerWidth - 16);
    const height = Math.min(320, options.length * 38 + 12);
    const below = window.innerHeight - r.bottom;
    const up = below < height + 16 && r.top > below;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: up ? r.top - 8 : r.bottom + 8, width, up, host: button.current?.closest("dialog") ?? document.body });
  };
  const close = (refocus = true) => {
    setOpen(null);
    if (refocus) button.current?.focus({ preventScroll: true });
  };
  const pick = (i: number) => {
    const o = options[i];
    if (o) onChange(o.value);
    close();
  };

  // While it's open: the list takes the keys; a press outside, a scroll or a resize closes it.
  useEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !button.current?.contains(t)) setOpen(null);
    };
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) setOpen(null);
    };
    const resize = () => setOpen(null);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", resize);
    };
  }, [open]);

  // Keep the lit option in view when the list is longer than its box.
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onListKey = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown") setActive((i) => Math.min(options.length - 1, i + 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(0, i - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(options.length - 1);
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Escape") close();
    else if (e.key === "Tab") return close(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={Boolean(open)}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          }
        }}
        aria-label={block ? `${label}: ${current?.label ?? ""}` : undefined}
        className={cn(
          "group flex shrink-0 items-center gap-1.5 rounded-xl pr-2.5 pl-3 text-[13px] transition-[box-shadow,background-color,translate] duration-300 outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]",
          block ? "min-h-10 w-full py-1.5 text-left" : "h-10 hover:-translate-y-px",
          changed && !block ? "bg-forest-50/95 shadow-[inset_0_0_0_1.5px_var(--color-forest-700),0_10px_22px_-14px_var(--color-forest-700)]" : "glass-inset",
          open && (!changed || block) && "shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.25)]",
        )}
      >
        {block ? (
          <span className="min-w-0 flex-1 font-medium text-ink">{current?.short ?? current?.label}</span>
        ) : (
          <>
            <span className={changed ? "text-forest-700" : "text-ink-3"}>{label}</span>
            <span className="font-semibold whitespace-nowrap text-ink">{current?.short ?? current?.label}</span>
          </>
        )}
        <IconChevronDown size={14} className={cn("ml-0.5 shrink-0 transition-transform duration-300", open && "rotate-180", changed && !block ? "text-forest-700" : "text-ink-3")} />
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={`${id}-${active}`}
            onKeyDown={onListKey}
            className={cn(
              "glass stage-scroll fixed z-[90] max-h-80 overflow-y-auto rounded-2xl p-1.5 outline-none",
              open.up ? "origin-bottom -translate-y-full [animation:menu-up_.18s_var(--ease-soft)_both]" : "origin-top [animation:menu-down_.18s_var(--ease-soft)_both]",
            )}
            style={{ left: open.left, top: open.top, width: open.width }}
          >
            {options.map((o, i) => {
              const selected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${id}-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={selected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(i)}
                  className={cn("flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-[13.5px] leading-snug transition-colors duration-150", i === active ? "bg-forest-700/10 text-ink" : "text-ink-2", selected && "font-semibold text-forest-800")}
                >
                  <span>{o.label}</span>
                  {selected && <IconCheck size={15} strokeWidth={2.4} className="shrink-0 text-forest-700" />}
                </li>
              );
            })}
          </ul>,
          open.host,
        )}
    </>
  );
}
