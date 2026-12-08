"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { Viewer } from "@/lib/viewer";
import { entryFor, shows } from "./nav";

/*
 * Tabs across the top of pages that belong together (2026-12-08, the
 * simpler sidebar): People, Clients, Field jobs, Sales and Reports are one
 * entry each, and their pages are tabs here. It lives in the workspace
 * layout, so it stays put while you switch tabs and the underline slides
 * to the new one (no slide under reduced motion). Underline tabs, never pills.
 * Shown only when the person can open more than one of them.
 */
export function SectionTabs({ viewer }: { viewer: Viewer }) {
  const pathname = usePathname();
  const entry = entryFor(pathname);
  const tabs = entry?.tabs?.filter((t) => shows(t, viewer)) ?? [];
  const refs = useRef(new Map<string, HTMLAnchorElement>());
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const active = tabs.find((t) => t.href === pathname)?.href;

  useLayoutEffect(() => {
    const el = active ? refs.current.get(active) : undefined;
    setBar(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [active, tabs.length]);

  if (!entry || tabs.length < 2) return null;
  return (
    <nav aria-label={entry.label} className="mx-auto mb-5 max-w-[1480px]">
      <div className="relative flex flex-wrap gap-x-6 gap-y-1 border-b border-[rgb(16_36_31/0.1)]">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            ref={(el) => {
              if (el) refs.current.set(t.href, el);
              else refs.current.delete(t.href);
            }}
            aria-current={t.href === pathname ? "page" : undefined}
            className={cn("relative pt-1 pb-2.5 text-[14px] font-semibold transition-colors", t.href === pathname ? "text-forest-800" : "text-ink-3 hover:text-ink")}
          >
            {t.label}
          </Link>
        ))}
        {bar && (
          <span
            aria-hidden="true"
            className="absolute -bottom-px left-0 h-[2px] bg-forest-700 transition-[transform,width] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
            style={{ width: bar.width, transform: `translateX(${bar.left}px)` }}
          />
        )}
      </div>
    </nav>
  );
}
