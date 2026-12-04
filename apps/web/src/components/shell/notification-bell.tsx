"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { IconAlert, IconArrowRight, IconBell, IconCamera, IconChat, IconCheck, IconPlus, IconSignature, IconSliders, IconTeam, IconTimer, type IconProps } from "@/components/icons";
import { alertWords, concernsMe, type AlertEvent } from "@/lib/alert-words";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { openTicketHere } from "@/lib/open-ticket";
import { createClient } from "@/lib/supabase/client";

/*
 * The bell: what happened on tickets that concern you (admins: the whole
 * workspace), the same list as Alerts on the phone. Loaded as the signed-in
 * person, so row-level security decides, and live over Realtime. "New" means
 * since you last opened it in this browser.
 */

type Alert = { id: string; kind: string; actor: string | null; code: string; title: string; who: string; text: string; at: number };
type Alerts = { me: string; isAdmin: boolean; alerts: Alert[] | null; failed: boolean; live: boolean; reload: () => void };

const AlertsContext = createContext<Alerts | null>(null);

const KEEP = 30;

async function loadAlerts(orgId: string, me: string, isAdmin: boolean): Promise<Alert[] | null> {
  const sb = createClient();
  const [events, onIt, logged, members] = await Promise.all([
    // Not an admin: look further back, or a busy workspace hides your own.
    sb.from("ticket_events").select("id, ticket_id, kind, actor, detail, at, tickets(number, title)").eq("org_id", orgId).order("at", { ascending: false }).limit(isAdmin ? 60 : 300),
    sb.from("ticket_assignees").select("ticket_id").eq("org_id", orgId).eq("user_id", me),
    sb.from("tickets").select("id").eq("org_id", orgId).eq("created_by", me),
    sb.from("memberships").select("user_id").eq("org_id", orgId),
  ]);
  if (events.error || onIt.error || logged.error || members.error) return null;
  const { data: profiles } = await sb.from("profiles").select("id, full_name").in("id", (members.data ?? []).map((m) => m.user_id as string));
  const first = new Map((profiles ?? []).map((p) => [p.id as string, ((p.full_name as string | null) ?? "").trim().split(/\s+/)[0] || "Unnamed"]));
  const mine = new Set([...(onIt.data ?? []).map((a) => a.ticket_id as string), ...(logged.data ?? []).map((t) => t.id as string)]);
  return (events.data as unknown as (AlertEvent & { tickets: { number: number; title: string } | null })[])
    .filter((e) => concernsMe(e, me, isAdmin, mine))
    .slice(0, KEEP)
    .map((e) => ({ id: String(e.id), kind: e.kind, actor: e.actor, code: `SNG-${e.tickets?.number ?? ""}`, title: e.tickets?.title ?? "", ...alertWords(e, me, (id) => first.get(id) ?? "Someone"), at: new Date(e.at).getTime() }));
}

/** One load and one live channel for the desktop and the phone-sized top bar. Without `who` (no workspace, or a support session) there's no bell. */
export function AlertsProvider({ who, children }: { who: { orgId: string; me: string; isAdmin: boolean } | null; children: ReactNode }) {
  const orgId = who?.orgId;
  const me = who?.me;
  const isAdmin = Boolean(who?.isAdmin);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [live, setLive] = useState(false);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    if (!orgId || !me) return;
    let here = true;
    let timer: number | undefined;
    const load = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadAlerts(orgId, me, isAdmin).then((a) => {
          if (!here) return;
          setFailed(!a);
          if (a) setAlerts(a);
        });
      }, 150);
    };
    load();
    const sb = createClient();
    const channel = sb
      .channel(`bell:${orgId}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, load)
      .subscribe((status) => {
        if (!here) return;
        setLive(status === "SUBSCRIBED");
        // Back after a dropped connection: catch up on what was missed.
        if (status === "SUBSCRIBED") load();
      });
    return () => {
      here = false;
      window.clearTimeout(timer);
      void sb.removeChannel(channel);
    };
  }, [orgId, me, isAdmin, asked]);

  const value = useMemo<Alerts | null>(() => (me ? { me, isAdmin, alerts, failed, live, reload: () => setAsked((n) => n + 1) } : null), [me, isAdmin, alerts, failed, live]);
  return <AlertsContext.Provider value={value}>{children}</AlertsContext.Provider>;
}

/** Whether changes are reaching this page as they happen. */
export function LiveStatus() {
  const ctx = useContext(AlertsContext);
  if (!ctx) return null;
  return (
    <span className="mr-2 hidden items-center gap-2 text-xs text-ink-3 xl:flex">
      <span className="relative flex size-2">
        {ctx.live && <span className="absolute inset-0 animate-ping bg-ok/50" />}
        <span className={cn("relative size-2", ctx.live ? "bg-ok" : "bg-sand-500")} />
      </span>
      {ctx.live ? "Live" : "Connecting…"}
    </span>
  );
}

/* ── When you last looked, per person, in this browser ── */
const seenKey = (me: string) => `snaglist:alerts-seen:${me}`;
const SEEN = "snaglist:alerts-seen";
function readSeen(me: string) {
  try {
    return Number(localStorage.getItem(seenKey(me)) ?? 0) || 0;
  } catch {
    return 0;
  }
}
function markSeen(me: string, at: number) {
  try {
    localStorage.setItem(seenKey(me), String(at));
  } catch {
    // Private window: the count just stays.
  }
  window.dispatchEvent(new Event(SEEN));
}
function onSeen(cb: () => void) {
  window.addEventListener(SEEN, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SEEN, cb);
    window.removeEventListener("storage", cb);
  };
}

function look(a: Alert): { bg: string; fg: string; Icon: (p: IconProps) => ReactNode } {
  const paper = "#fffdf9";
  if (a.kind === "sla_risk") return { bg: "#b45309", fg: paper, Icon: IconTimer };
  if (a.kind === "sla_breached") return { bg: "#b3261e", fg: paper, Icon: IconTimer };
  const Icon = { created: IconPlus, assigned: IconTeam, priority: IconAlert, attachment: IconCamera, update: IconChat, customer_message: IconChat, signoff: IconSignature, resolution: IconCheck }[a.kind] ?? IconArrowRight;
  // Customers aren't members, so no kit: the customer thread's amber.
  if (!a.actor) return { bg: "#b8873a", fg: paper, Icon };
  const kit = kitFor(a.actor);
  return { bg: kit.bg, fg: kit.fg, Icon };
}

function ago(at: number, now: number) {
  const m = Math.max(0, Math.round((now - at) / 60000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}

export function NotificationBell({ className, panelClassName }: { className: string; panelClassName: string }) {
  const ctx = useContext(AlertsContext);
  const me = ctx?.me ?? "";
  const seen = useSyncExternalStore(onSeen, () => readSeen(me), () => Number.MAX_SAFE_INTEGER);
  // While open: what counted as new when you opened it, and the clock for "5m".
  const [open, setOpen] = useState<{ since: number; now: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const isOpen = open !== null;
  const newest = ctx?.alerts?.[0]?.at ?? 0;

  // Anything that arrives while you're looking counts as seen.
  useEffect(() => {
    if (isOpen && me) markSeen(me, Math.max(Date.now(), newest));
  }, [isOpen, me, newest]);

  useEffect(() => {
    if (!isOpen) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(null);
      button.current?.focus();
    };
    const tick = window.setInterval(() => setOpen((o) => o && { ...o, now: Date.now() }), 30000);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [isOpen]);

  if (!ctx) return null;
  const unread = (ctx.alerts ?? []).filter((a) => a.at > seen).length;

  return (
    <div ref={box} className="sm:relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(open ? null : { since: seen, now: Date.now() })}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        className={cn("relative grid place-items-center transition", className, isOpen && "bg-paper text-ink")}
      >
        <IconBell size={20} />
        {unread > 0 && !isOpen && (
          <span key={unread} aria-hidden="true" className="pop-in absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center bg-breach px-1 font-mono text-[10px] font-semibold text-paper ring-2 ring-sand-200">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" className={cn("panel-in absolute z-40 flex max-h-[min(560px,calc(100dvh-9rem))] flex-col border border-sand-300 bg-paper shadow-[0_18px_40px_rgb(10_33_28/0.22)]", panelClassName)}>
          <header className="flex items-center gap-3 border-b border-sand-200 px-4 py-3">
            <h2 className="flex-1 text-[15px] font-semibold text-ink">Notifications</h2>
            <Link href="/settings#notifications" onClick={() => setOpen(null)} className="flex items-center gap-1.5 text-[12.5px] font-semibold text-forest-700 hover:underline">
              <IconSliders size={15} /> Settings
            </Link>
          </header>
          {ctx.alerts?.length ? (
            <ul className="min-h-0 flex-1 divide-y divide-sand-200 overflow-y-auto overscroll-contain">
              {ctx.alerts.map((a) => {
                const { bg, fg, Icon } = look(a);
                const fresh = a.at > open.since;
                return (
                  <li key={a.id}>
                    <Link
                      href={`/tickets?ticket=${a.code}`}
                      onClick={() => {
                        setOpen(null);
                        openTicketHere(a.code);
                      }}
                      className={cn("flex transition hover:bg-sand-100", !fresh && "bg-sand-50")}>
                      <span className="grid w-11 shrink-0 place-items-center" style={{ backgroundColor: bg, color: fg }}>
                        <Icon size={18} />
                      </span>
                      <span className="min-w-0 flex-1 px-3 py-2.5">
                        <span className="line-clamp-2 text-[13.5px] leading-snug text-ink-2">
                          <span className="font-semibold text-ink">{a.who}</span> {a.text}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-ink-3">
                          <span className="code-tag text-[11px] text-ink">{a.code}</span> · {a.title}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1.5 py-3 pr-3">
                        <span className="font-mono text-[10.5px] text-ink-3">{ago(a.at, open.now)}</span>
                        {fresh && (
                          <span className="size-2 bg-forest-700">
                            <span className="sr-only">New</span>
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-4 py-6">
              {ctx.alerts ? (
                <>
                  <p className="text-[14.5px] font-semibold text-ink">All quiet</p>
                  <p className="mt-1 text-[13px] text-ink-2">{ctx.isAdmin ? "Every ticket logged or moved by someone else shows up here." : "When someone gives you a ticket or moves one of yours, it shows up here."}</p>
                </>
              ) : ctx.failed ? (
                <>
                  <p className="text-[14.5px] font-semibold text-ink">Couldn&rsquo;t load your notifications</p>
                  <button type="button" onClick={ctx.reload} className="mt-2 text-[13px] font-semibold text-forest-700 underline">
                    Try again
                  </button>
                </>
              ) : (
                <p className="text-[13px] text-ink-3">Loading…</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
