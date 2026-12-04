"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { IconBuilding, IconClose, IconPeople, IconPin, IconSearch, IconServer, IconTicket, type IconProps } from "@/components/icons";
import { Kbd } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { openHere } from "@/lib/open-here";
import { FOUND_LABEL, loadSearch, searchAll, type Found, type FoundKind } from "@/lib/search";
import { createClient } from "@/lib/supabase/client";

const ICON: Record<FoundKind, (p: IconProps) => ReactNode> = { ticket: IconTicket, client: IconBuilding, contact: IconPeople, site: IconPin, asset: IconServer };

/** Read again when the box is used after this long, so new records turn up. */
const STALE_MS = 30_000;

/** Search tickets, clients, contacts, sites and equipment. ↑/↓ to choose, Enter opens, Esc closes. */
function SearchBox({ orgId, shortcut, autoFocus, onDone }: { orgId: string; shortcut?: boolean; autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const readAt = useRef(0);
  const [all, setAll] = useState<Found[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);

  const groups = useMemo(() => (all ? searchAll(all, query) : []), [all, query]);
  const flat = groups.flatMap((g) => g.items);
  const showing = open && query.trim().length > 0;
  const chosen = flat[Math.min(at, flat.length - 1)];
  const optionId = (f: Found) => `${listId}-${f.kind}-${f.id}`;

  function read() {
    if (Date.now() - readAt.current < STALE_MS) return;
    readAt.current = Date.now();
    void loadSearch(createClient(), orgId)
      .catch(() => null)
      .then((found) => {
        setFailed(!found);
        if (found) setAll(found);
        else readAt.current = 0;
      });
  }

  function close() {
    setOpen(false);
    setQuery("");
    setAt(0);
    input.current?.blur();
    onDone?.();
  }

  function go(f: Found) {
    close();
    openHere(f.open.key, f.open.value);
    router.push(f.open.href);
  }

  // "/" anywhere jumps here (pages with their own search take it first).
  useEffect(() => {
    if (!shortcut) return;
    function onKey(e: globalThis.KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))) return;
      e.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Keep the chosen result in view.
  const chosenId = chosen ? optionId(chosen) : undefined;
  useEffect(() => {
    if (showing && chosenId) document.getElementById(chosenId)?.scrollIntoView({ block: "nearest" });
  }, [showing, chosenId]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && flat.length) {
      e.preventDefault();
      setOpen(true);
      setAt((i) => (Math.min(i, flat.length - 1) + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing && showing && chosen) {
      e.preventDefault();
      go(chosen);
    }
  }

  return (
    <div ref={box} className="relative w-full">
      <label className="group relative flex h-11 w-full border border-sand-300 bg-paper shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors hover:border-sand-500 focus-within:border-forest-700 hover:focus-within:border-forest-700">
        <span className="sr-only">Search tickets, clients, sites and equipment</span>
        <span className="grid w-11 shrink-0 place-items-center text-ink-3 transition-colors group-focus-within:text-forest-700">
          <IconSearch size={17} />
        </span>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded={showing}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showing ? chosenId : undefined}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          autoFocus={autoFocus}
          value={query}
          onFocus={() => {
            setOpen(true);
            read();
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
            setOpen(true);
            read();
          }}
          onKeyDown={onKeyDown}
          placeholder="Search tickets, clients, sites, assets…"
          className="h-full min-w-0 flex-1 bg-transparent pr-3.5 text-sm text-ink outline-none placeholder:text-ink-3"
        />
        <span className="grid place-items-center pr-2">
          {query || onDone ? (
            <button type="button" onClick={close} aria-label={query ? "Clear search" : "Close search"} className="grid size-8 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-ink">
              <IconClose size={15} />
            </button>
          ) : (
            <span className="pr-1">
              <Kbd>/</Kbd>
            </span>
          )}
        </span>
        <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-[2px] origin-left scale-x-0 bg-forest-700 transition-transform duration-300 group-focus-within:scale-x-100" />
      </label>

      {showing && (
        <div className="panel-in absolute inset-x-0 top-[calc(100%+8px)] z-40 max-h-[min(560px,calc(100dvh-9rem))] overflow-y-auto overscroll-contain border border-sand-300 bg-paper shadow-[0_18px_40px_rgb(10_33_28/0.22)] lg:min-w-[520px]">
          {flat.length > 0 ? (
            <div id={listId} role="listbox" aria-label="Search results">
              {groups.map((g) => {
                const Icon = ICON[g.kind];
                return (
                  <div key={g.kind} role="group" aria-label={FOUND_LABEL[g.kind]} className="border-b border-sand-200 py-2 last:border-b-0">
                    <p className="print-label flex justify-between px-4 py-1 text-ink-3" aria-hidden="true">
                      {FOUND_LABEL[g.kind]}
                      {g.more > 0 && <span>{g.more} more: keep typing</span>}
                    </p>
                    {g.items.map((f) => (
                      <Link
                        key={f.id}
                        id={optionId(f)}
                        role="option"
                        aria-selected={f === chosen}
                        tabIndex={-1}
                        href={f.open.href}
                        prefetch={false}
                        onPointerMove={() => f !== chosen && setAt(flat.indexOf(f))}
                        onClick={(e) => {
                          // Ctrl, ⌘ or Shift click opens it in a new tab, as any link does.
                          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                          e.preventDefault();
                          go(f);
                        }}
                        className={cn("flex items-center gap-3 border-l-[3px] py-2 pr-4 pl-[13px]", f === chosen ? "border-forest-700 bg-forest-50" : "border-transparent")}
                      >
                        <Icon size={17} className={cn("shrink-0", f === chosen ? "text-forest-700" : "text-ink-3")} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-ink">{f.title}</span>
                          <span className="block truncate text-[12px] text-ink-3">{f.sub}</span>
                        </span>
                        {f.code && (
                          <span className="shrink-0 text-right">
                            <span className="code-tag block text-[11px] text-ink">{f.code}</span>
                            {f.closed && <span className="block text-[11px] text-ink-3">Closed</span>}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <p role="status" className="px-4 py-5 text-[13.5px] text-ink-2">
              {all ? `Nothing matches “${query.trim()}”.` : failed ? "Search couldn’t load. Check your connection and type again." : "Searching…"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Desktop: the field in the top bar. */
export function GlobalSearch({ orgId }: { orgId: string }) {
  return (
    <div className="w-full max-w-[440px]">
      <SearchBox orgId={orgId} shortcut />
    </div>
  );
}

/** Phone-sized screens: a button that opens the field over the top bar. */
export function SearchButton({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center text-ink-2 transition hover:bg-sand-100" aria-label="Search" aria-expanded={open}>
        <IconSearch size={20} />
      </button>
      {open && (
        <div className="absolute inset-0 z-40 flex items-center bg-sand-200 px-3">
          <SearchBox orgId={orgId} autoFocus onDone={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}
