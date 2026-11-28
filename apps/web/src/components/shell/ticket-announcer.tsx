"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { createClient } from "@/lib/supabase/client";
import { usePeople } from "@/components/live/live-data";
import { IconClose, IconPlus, IconTeam } from "@/components/icons";

type Notice = { key: string; kind: "created" | "added"; code: string; title: string; actor: string | null; leaving?: boolean };

const LIFE_MS = 7000;

/**
 * Announces tickets as they happen, on every workspace page: admins hear
 * about every ticket logged (from the phone or the web), and anyone put
 * on a ticket hears that it's theirs. Cards slide in from the right and
 * settle (no bounce), drain for a few seconds and slide away. Realtime
 * only delivers history rows this person may read.
 */
export function TicketAnnouncer({ orgId, me, isAdmin }: { orgId: string; me: string; isAdmin: boolean }) {
  const router = useRouter();
  const people = usePeople();
  const [notices, setNotices] = useState<Notice[]>([]);
  const timers = useRef(new Map<string, number>());

  function dismiss(key: string) {
    setNotices((n) => n.map((x) => (x.key === key ? { ...x, leaving: true } : x)));
    window.setTimeout(() => setNotices((n) => n.filter((x) => x.key !== key)), 320);
  }

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`announcer:${orgId}:${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, (p) => {
        const e = p.new as { id: number; kind: string; actor: string | null; detail: { number?: number; title?: string; added?: string[] } };
        if (e.actor === me) return;
        const added = e.kind === "assigned" && (e.detail.added ?? []).includes(me);
        const created = e.kind === "created" && isAdmin;
        if (!added && !created) return;
        const notice: Notice = { key: String(e.id), kind: added ? "added" : "created", code: `SNG-${e.detail.number ?? ""}`, title: e.detail.title ?? "", actor: e.actor };
        setNotices((n) => [notice, ...n].slice(0, 4));
        timers.current.set(notice.key, window.setTimeout(() => dismiss(notice.key), LIFE_MS));
      })
      .subscribe();
    const all = timers.current;
    return () => {
      void supabase.removeChannel(channel);
      all.forEach((t) => window.clearTimeout(t));
    };
  }, [orgId, me, isAdmin]);

  if (!notices.length) return null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed top-20 right-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      {notices.map((n) => {
        const actor = n.actor ? people[n.actor] : undefined;
        const kit = kitFor(n.actor ?? n.key);
        return (
          <div
            key={n.key}
            className={cn("pointer-events-auto relative overflow-hidden bg-forest-950 shadow-[0_18px_40px_rgb(10_33_28/0.35)]", n.leaving ? "toast-out" : "toast-in")}
            onMouseEnter={() => window.clearTimeout(timers.current.get(n.key))}
            onMouseLeave={() => timers.current.set(n.key, window.setTimeout(() => dismiss(n.key), 2500))}
          >
            <button
              type="button"
              onClick={() => {
                dismiss(n.key);
                router.push(`/tickets?ticket=${n.code}`);
              }}
              className="flex w-full text-left"
            >
              <span className="grid w-14 shrink-0 place-items-center" style={{ backgroundColor: kit.bg, color: kit.fg }}>
                {n.kind === "created" ? <IconPlus size={22} /> : <IconTeam size={22} />}
              </span>
              <span className="min-w-0 flex-1 px-4 py-3">
                <span className="code-tag block text-[10.5px] tracking-[0.08em] text-sand-400 uppercase">
                  {n.kind === "created" ? "New ticket" : "You're on a ticket"} · {n.code}
                </span>
                <span className="mt-0.5 block truncate text-[14px] font-semibold text-paper">{n.title}</span>
                <span className="block truncate text-[12px] text-on-dark-2">{n.kind === "created" ? `Logged by ${actor?.name ?? "someone"}` : `${actor?.name ?? "An admin"} put you on it`}</span>
              </span>
            </button>
            <button type="button" onClick={() => dismiss(n.key)} aria-label="Dismiss" className="absolute top-2 right-2 grid size-7 place-items-center text-on-dark-3 transition hover:text-paper">
              <IconClose size={14} />
            </button>
            <span aria-hidden="true" className="toast-drain absolute inset-x-0 bottom-0 h-[3px] origin-left" style={{ backgroundColor: kit.bg, animationDuration: `${LIFE_MS}ms` }} />
          </div>
        );
      })}
    </div>
  );
}
