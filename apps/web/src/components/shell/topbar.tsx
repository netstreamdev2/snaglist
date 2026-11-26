"use client";

import { useEffect, useRef } from "react";
import { IconBell, IconPlus, IconQr, IconSearch } from "@/components/icons";
import { Kbd } from "@/components/ui/primitives";

/** Desktop top bar. Press "/" anywhere to jump to search. */
export function Topbar() {
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        search.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-20 hidden h-[72px] items-center gap-4 border-b border-sand-300/70 bg-sand-200/85 px-8 backdrop-blur-xl lg:flex">
      {/* Search: same sharp field as sign-in, icon inside */}
      <label className="group relative flex h-11 w-full max-w-[440px] border border-sand-300 bg-paper shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors hover:border-sand-500 focus-within:border-forest-700 hover:focus-within:border-forest-700">
        <span className="sr-only">Search tickets, clients, sites and assets</span>
        <span className="grid w-11 shrink-0 place-items-center text-ink-3 transition-colors group-focus-within:text-forest-700">
          <IconSearch size={17} />
        </span>
        <input
          ref={search}
          type="search"
          placeholder="Search tickets, clients, sites, assets…"
          className="h-full min-w-0 flex-1 bg-transparent pr-3.5 text-sm text-ink outline-none placeholder:text-ink-3"
        />
        <span className="grid place-items-center pr-3">
          <Kbd>/</Kbd>
        </span>
        <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-[2px] origin-left scale-x-0 bg-forest-700 transition-transform duration-300 group-focus-within:scale-x-100" />
      </label>

      <div className="ml-auto flex items-center gap-2">
        <span className="mr-2 hidden items-center gap-2 text-xs text-ink-3 xl:flex">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ping bg-ok/50" />
            <span className="relative size-2 bg-ok" />
          </span>
          Live · synced just now
        </span>
        <button
          type="button"
          className="grid size-11 place-items-center border border-sand-300 text-ink-2 transition hover:border-forest-700 hover:bg-paper hover:text-ink"
          aria-label="QR stickers"
          title="QR stickers"
        >
          <IconQr size={19} />
        </button>
        <button
          type="button"
          className="relative grid size-11 place-items-center border border-sand-300 text-ink-2 transition hover:border-forest-700 hover:bg-paper hover:text-ink"
          aria-label="Notifications, 3 unread"
        >
          <IconBell size={19} />
          <span className="absolute top-2.5 right-3 size-2 bg-risk ring-2 ring-sand-200" />
        </button>
        <button
          type="button"
          className="ml-1 flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800 focus-visible:shadow-[inset_0_0_0_2px_var(--color-sand-400)] focus-visible:outline-none active:translate-y-px"
        >
          <IconPlus size={18} strokeWidth={2} />
          New ticket
        </button>
      </div>
    </header>
  );
}
