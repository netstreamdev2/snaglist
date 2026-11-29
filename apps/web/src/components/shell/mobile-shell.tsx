"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { cn } from "@/lib/cn";
import { LogoMark } from "@/components/brand/logo";
import { IconBell, IconChat, IconClose, IconHardHat, IconHeadset, IconMenu, IconOverview, IconPlus, IconSearch, IconTerminal, IconTicket } from "@/components/icons";
import { pertains } from "@/lib/roles";
import type { Viewer } from "@/lib/viewer";
import { SidebarContent } from "./sidebar";

/** Phone & tablet chrome: top bar, slide-in drawer, bottom tab bar. */
export function MobileShell({ viewer }: { viewer: Viewer }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  const close = () => drawer.current?.close();

  const tabs = [
    { href: "/dashboard", label: "Overview", icon: IconOverview },
    { href: "/tickets", label: "Tickets", icon: IconTicket },
    null,
    // The two last slots: the desks that pertain to this person (by job title), then Chat.
    ...[
      { href: "/field", label: "Field", icon: IconHardHat, rel: "field" as const },
      { href: "/support", label: "Support", icon: IconHeadset, rel: "support" as const },
      { href: "/dev", label: "Dev", icon: IconTerminal, rel: "dev" as const },
      { href: "/chat", label: "Chat", icon: IconChat, rel: null },
    ]
      .filter((d) => !d.rel || pertains(d.rel, viewer))
      .slice(0, 2),
  ];

  return (
    <>
      {/* Top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-sand-300/70 bg-sand-200/90 px-3 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => drawer.current?.showModal()}
          className="grid size-10 place-items-center text-ink transition hover:bg-sand-100"
          aria-label="Open menu"
        >
          <IconMenu size={22} />
        </button>
        <Link href="/dashboard" className="flex items-center gap-2" aria-label="Snaglist overview">
          <LogoMark className="h-6 w-auto text-forest-700" />
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="grid size-10 place-items-center text-ink-2 transition hover:bg-sand-100" aria-label="Search">
            <IconSearch size={20} />
          </button>
          <button type="button" className="relative grid size-10 place-items-center text-ink-2 transition hover:bg-sand-100" aria-label="Notifications, 3 unread">
            <IconBell size={20} />
            <span className="absolute top-2.5 right-2.5 size-2 bg-risk ring-2 ring-sand-200" />
          </button>
        </div>
      </header>

      {/* Drawer */}
      <dialog
        ref={drawer}
        onClick={(e) => e.target === drawer.current && close()}
        className="m-0 h-dvh max-h-none w-[300px] max-w-[86vw] bg-transparent p-0 backdrop:bg-forest-950/50 backdrop:backdrop-blur-sm open:animate-[drawer-in_.35s_var(--ease-soft)] lg:hidden"
        aria-label="Menu"
      >
        <div className="relative h-full">
          <SidebarContent viewer={viewer} onNavigate={close} />
          <button
            type="button"
            onClick={close}
            className="absolute top-3 right-3 grid size-10 place-items-center text-on-dark-2 transition hover:bg-on-dark/10 hover:text-paper"
            aria-label="Close menu"
          >
            <IconClose size={20} />
          </button>
        </div>
      </dialog>

      {/* Bottom tab bar */}
      <nav
        aria-label="Quick"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-sand-300/80 bg-paper/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {tabs.map((tab) =>
            tab === null ? (
              <li key="new" className="grid place-items-center drop-shadow-[0_10px_14px_rgb(26_79_67/0.35)]">
                <Link
                  href="/tickets/new"
                  aria-label="Log a ticket"
                  className="-mt-7 grid h-14 w-16 place-items-center bg-forest-700 text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.15)] transition active:scale-95"
                >
                  <IconPlus size={24} strokeWidth={2} />
                </Link>
              </li>
            ) : (
              <li key={tab.href} className="h-full">
                <Link
                  href={tab.href}
                  aria-current={pathname === tab.href ? "page" : undefined}
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors",
                    pathname === tab.href ? "text-forest-700" : "text-ink-3 hover:text-ink",
                  )}
                >
                  {pathname === tab.href && <span className="absolute inset-x-4 top-0 h-[2px] bg-forest-700" aria-hidden="true" />}
                  <tab.icon size={22} />
                  {tab.label}
                </Link>
              </li>
            ),
          )}
        </ul>
      </nav>
    </>
  );
}
