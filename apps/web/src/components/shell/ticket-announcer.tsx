"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { openTicketHere } from "@/lib/open-ticket";
import { createClient } from "@/lib/supabase/client";
import { usePeople } from "@/components/live/live-data";
import { IconArrowRight, IconChat, IconClose, IconPlus, IconTeam, IconTimer } from "@/components/icons";

type Notice = { key: string; kind: "created" | "added" | "risk" | "breached" | "update" | "moved" | "customer"; code: string; title: string; actor: string | null; line?: string; leaving?: boolean };

const SLA_LOOK = {
  risk: { bg: "#b45309", label: "About to breach", line: "Update it now, or pause it if you're waiting on a third party" },
  breached: { bg: "#b3261e", label: "SLA breached", line: "Past the agreed time: update the ticket and the client" },
} as const;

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

  // The person's notification settings (the same row the phone uses; Me → Notifications there).
  const want = useRef<Record<string, boolean>>({});
  useEffect(() => {
    const supabase = createClient();
    void supabase
      .from("notification_settings")
      .select("settings")
      .eq("user_id", me)
      .maybeSingle()
      .then(({ data }) => (want.current = (data?.settings as Record<string, boolean>) ?? {}));
    const ch = supabase
      .channel(`notify-prefs-web:${me}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notification_settings", filter: `user_id=eq.${me}` }, (p) => (want.current = ((p.new as { settings?: Record<string, boolean> })?.settings ?? {}) as Record<string, boolean>))
      .subscribe();
    return () => void supabase.removeChannel(ch);
  }, [me]);

  useEffect(() => {
    const supabase = createClient();
    const allowed = (key: string, fallback: boolean) => want.current[key] ?? fallback;
    const channel = supabase
      .channel(`announcer:${orgId}:${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, (p) => {
        const e = p.new as { id: number; kind: string; actor: string | null; ticket_id: string; detail: { number?: number; title?: string; added?: string[]; body?: string; to?: string; reopened?: boolean; waiting_on?: string; from_customer?: boolean; name?: string } };
        if (e.actor === me || !allowed("popup", true)) return;
        // SLA about to breach / breached (the database checks every minute): admins hear about any ticket, others about theirs.
        if (e.kind === "sla_risk" || e.kind === "sla_breached") {
          if (!allowed("slaAlerts", true)) return;
          const show = () => {
            const notice: Notice = { key: String(e.id), kind: e.kind === "sla_risk" ? "risk" : "breached", code: `SNG-${e.detail.number ?? ""}`, title: e.detail.title ?? "", actor: null };
            setNotices((n) => [notice, ...n].slice(0, 4));
            timers.current.set(notice.key, window.setTimeout(() => dismiss(notice.key), LIFE_MS * 1.5));
          };
          if (isAdmin) show();
          else
            void supabase
              .from("ticket_assignees")
              .select("user_id")
              .eq("ticket_id", e.ticket_id)
              .eq("user_id", me)
              .maybeSingle()
              .then(({ data }) => data && show());
          return;
        }
        // The customer wrote through their link: the ticket's people, whoever logged it, and admins ("Ticket updates").
        if (e.kind === "customer_message" && e.detail.from_customer && allowed("ticketUpdates", true)) {
          void Promise.all([
            supabase.from("ticket_assignees").select("user_id").eq("ticket_id", e.ticket_id).eq("user_id", me).maybeSingle(),
            supabase.from("tickets").select("created_by").eq("id", e.ticket_id).maybeSingle(),
          ]).then(([a, t]) => {
            if (!isAdmin && !a.data && t.data?.created_by !== me) return;
            const notice: Notice = { key: String(e.id), kind: "customer", code: `SNG-${e.detail.number ?? ""}`, title: e.detail.title ?? "", actor: null, line: `${e.detail.name ?? "The customer"}: ${(e.detail.body ?? "").slice(0, 120)}` };
            setNotices((n) => [notice, ...n].slice(0, 4));
            timers.current.set(notice.key, window.setTimeout(() => dismiss(notice.key), LIFE_MS * 1.5));
          });
          return;
        }
        // Updates and moves on a ticket you're on (or logged): by "Ticket updates" in your settings.
        if ((e.kind === "update" || e.kind === "status") && allowed("ticketUpdates", true)) {
          const MOVED: Record<string, string> = { new: "Back to new", in_progress: "In progress", en_route: "On the way", on_site: "On site", waiting_client: "Waiting on the client", third_party: "Waiting on a third party", done: "Closed" };
          const line = e.kind === "update" ? (e.detail.body ?? "").slice(0, 120) : e.detail.reopened ? "Reopened" : `${MOVED[e.detail.to ?? ""] ?? "Moved"}${e.detail.waiting_on ? `: ${e.detail.waiting_on}` : ""}`;
          void Promise.all([
            supabase.from("ticket_assignees").select("user_id").eq("ticket_id", e.ticket_id).eq("user_id", me).maybeSingle(),
            supabase.from("tickets").select("created_by").eq("id", e.ticket_id).maybeSingle(),
          ]).then(([a, t]) => {
            if (!a.data && t.data?.created_by !== me) return;
            const notice: Notice = { key: String(e.id), kind: e.kind === "update" ? "update" : "moved", code: `SNG-${e.detail.number ?? ""}`, title: e.detail.title ?? "", actor: e.actor, line };
            setNotices((n) => [notice, ...n].slice(0, 4));
            timers.current.set(notice.key, window.setTimeout(() => dismiss(notice.key), LIFE_MS));
          });
          return;
        }
        const added = e.kind === "assigned" && (e.detail.added ?? []).includes(me) && allowed("ticketAssigned", true);
        const created = e.kind === "created" && allowed("ticketNew", isAdmin);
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
        const sla = n.kind === "risk" || n.kind === "breached" ? SLA_LOOK[n.kind] : null;
        // Customers aren't members, so no kit: the customer thread's amber.
        const kit = sla ? { bg: sla.bg, fg: "#fffdf9" } : n.kind === "customer" ? { bg: "#b8873a", fg: "#fffdf9" } : kitFor(n.actor ?? n.key);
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
                openTicketHere(n.code);
                router.push(`/tickets?ticket=${n.code}`);
              }}
              className="flex w-full text-left"
            >
              <span className="grid w-14 shrink-0 place-items-center" style={{ backgroundColor: kit.bg, color: kit.fg }}>
                {sla ? <IconTimer size={22} /> : n.kind === "created" ? <IconPlus size={22} /> : n.kind === "update" || n.kind === "customer" ? <IconChat size={22} /> : n.kind === "moved" ? <IconArrowRight size={22} /> : <IconTeam size={22} />}
              </span>
              <span className="min-w-0 flex-1 px-4 py-3">
                <span className="code-tag block text-[10.5px] tracking-[0.08em] text-sand-400 uppercase">
                  {sla ? sla.label : n.kind === "created" ? "New ticket" : n.kind === "customer" ? "The customer wrote" : n.kind === "update" ? `Update from ${actor?.name.split(" ")[0] ?? "someone"}` : n.kind === "moved" ? `${actor?.name.split(" ")[0] ?? "Someone"} moved it` : "You're on a ticket"} · {n.code}
                </span>
                <span className="mt-0.5 block truncate text-[14px] font-semibold text-paper">{n.title}</span>
                <span className="block truncate text-[12px] text-on-dark-2">{sla ? sla.line : n.line ? n.line : n.kind === "created" ? `Logged by ${actor?.name ?? "someone"}` : `${actor?.name ?? "An admin"} put you on it`}</span>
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
