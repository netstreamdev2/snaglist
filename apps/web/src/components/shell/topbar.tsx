"use client";

import Link from "next/link";
import { IconPlus } from "@/components/icons";
import { AskSnagButton } from "@/components/ai/snag-ai";
import { GlobalSearch } from "./global-search";
import { LiveStatus, NotificationBell } from "./notification-bell";

/** Desktop top bar. Press "/" anywhere to jump to search (there is none outside a workspace). */
export function Topbar({ orgId }: { orgId?: string }) {
  return (
    <header className="shell-topbar sticky top-0 z-20 hidden h-[72px] items-center gap-4 border-b border-sand-300/70 bg-sand-200/85 px-8 backdrop-blur-xl lg:flex">
      {orgId && <GlobalSearch orgId={orgId} />}

      <div className="ml-auto flex items-center gap-2">
        <LiveStatus />
        <AskSnagButton />
        <NotificationBell className="size-11 border border-sand-300 text-ink-2 hover:border-forest-700 hover:bg-paper hover:text-ink" panelClassName="top-[calc(100%+8px)] right-0 w-[400px]" />
        <Link
          href="/tickets/new"
          className="ml-1 flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800 focus-visible:shadow-[inset_0_0_0_2px_var(--color-sand-400)] focus-visible:outline-none active:translate-y-px"
        >
          <IconPlus size={18} strokeWidth={2} />
          New ticket
        </Link>
      </div>
    </header>
  );
}
