"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { leaveSupportView } from "@/app/actions/support-session";
import type { Viewer } from "@/lib/viewer";
import { IconChat, IconEye, IconLock, IconLogout } from "@/components/icons";

const fmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/**
 * Snaglist support is inside someone else's workspace: say so on every
 * page, with how long is left, what the grant covers, and a way out.
 * When the time runs out the page re-renders from the server, which
 * sends them back to Organisations.
 */
export function SupportSessionBar({ support, orgName }: { support: NonNullable<Viewer["support"]>; orgName: string }) {
  const router = useRouter();
  const [left, setLeft] = useState<string | null>(null);

  useEffect(() => {
    const end = new Date(support.expiresIso).getTime();
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      const m = Math.ceil(s / 60);
      setLeft(m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m left` : `${m}m left`);
      if (s === 0) router.refresh();
    };
    const first = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 15000);
    const last = window.setTimeout(tick, Math.min(Math.max(0, end - Date.now() + 500), 2 ** 31 - 1));
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
      window.clearTimeout(last);
    };
  }, [support.expiresIso, router]);

  return (
    <div role="status" className="grain-dark panel-in relative overflow-hidden bg-forest-950 text-on-dark">
      <span aria-hidden="true" className="request-sweep absolute inset-x-0 bottom-0 h-[2px] opacity-70" />
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <span className="relative grid size-7 shrink-0 place-items-center bg-sand-400 text-forest-950">
          <span aria-hidden="true" className="ring-out absolute -inset-0.5 border border-sand-400" />
          <IconEye size={16} />
        </span>
        <p className="min-w-0 flex-1 text-[13px]">
          <strong className="font-semibold text-paper">Support view · {orgName}</strong>
          <span className="text-on-dark-2">
            {" "}
            · read only · opened by {support.grantedBy} until {fmt.format(new Date(support.expiresIso))}
            {left && <span className="code-tag ml-1 text-[11.5px] text-sand-400">({left})</span>}
          </span>
        </p>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-on-dark-2">
          {support.includeChat ? <IconChat size={15} className="text-sand-400" /> : <IconLock size={14} />}
          {support.includeChat ? "Chat included" : "No chat"}
        </span>
        <form action={leaveSupportView}>
          <button type="submit" className="inline-flex h-8 items-center gap-1.5 border border-on-dark/25 px-3 text-[12.5px] font-semibold text-paper transition hover:bg-on-dark/10">
            <IconLogout size={14} />
            Leave
          </button>
        </form>
      </div>
      <p className="sr-only">Every page you open here is written to {orgName}&rsquo;s audit log.</p>
    </div>
  );
}
