"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLive } from "@/components/live/live-data";
import { IconAlert, IconCheck, IconHeadset, IconPeople, IconSignature, IconTicket, type IconProps } from "@/components/icons";
import { statusMeta, type TicketStatus } from "@/lib/mock-data";
import { GlassCard, GlassIcon, HUE } from "./glass";

export type FeedEvent = { id: string; kind: string; actor: string | null; at: string; number: number; title: string; detail: Record<string, unknown> };

/** Each kind of change wears its own colour, so the feed reads at a glance. */
const TONE = {
  ticket: { Icon: IconTicket, hue: HUE.harbour },
  people: { Icon: IconPeople, hue: HUE.plum },
  sla: { Icon: IconAlert, hue: HUE.brick },
  done: { Icon: IconCheck, hue: HUE.teal },
  sign: { Icon: IconSignature, hue: HUE.olive },
  customer: { Icon: IconHeadset, hue: "#b8873a" },
} satisfies Record<string, { Icon: (p: IconProps) => ReactNode; hue: string }>;

const DB_STATUS: Record<string, TicketStatus> = { waiting_client: "waiting" };

function describe(e: FeedEvent, who: string): { tone: keyof typeof TONE; text: string } {
  const to = String(e.detail.to ?? "");
  switch (e.kind) {
    case "created":
      return { tone: "ticket", text: `${who} logged it` };
    case "assigned":
      return { tone: "people", text: `${who} changed who's on it` };
    case "status":
      return to === "done" ? { tone: "done", text: `${who} closed it` } : { tone: "ticket", text: `${who} moved it to ${(statusMeta[DB_STATUS[to] ?? (to as TicketStatus)]?.label ?? "a new status").toLowerCase()}` };
    case "sla_risk":
      return { tone: "sla", text: "SLA about to breach" };
    case "sla_breached":
      return { tone: "sla", text: "SLA breached" };
    case "signoff":
      return { tone: "sign", text: "Signed off by the client" };
    case "customer_message":
      return { tone: "customer", text: e.detail.from_customer ? "The customer wrote" : `${who} wrote to the customer` };
    case "attachment":
      return { tone: "ticket", text: `${who} added a file` };
    case "update":
      return { tone: "ticket", text: `${who} posted an update` };
    default:
      return { tone: "ticket", text: `${who} updated it` };
  }
}

function ago(at: string, nowMs: number) {
  const m = Math.max(0, Math.round((nowMs - new Date(at).getTime()) / 60_000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}

export function ActivityFeed({ events, index = 0 }: { events: FeedEvent[]; index?: number }) {
  const { people, nowMs } = useLive();
  return (
    <GlassCard
      id="activity"
      title="Activity"
      subtitle="The latest on every ticket"
      index={index}
      icon={
        <GlassIcon hue={HUE.teal} size={36}>
          <IconTicket size={18} />
        </GlassIcon>
      }
    >
      {events.length === 0 && <p className="text-[13.5px] text-ink-3">Nothing yet. Every change to a ticket shows up here.</p>}
      <ul className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-[17px] before:w-px before:bg-[rgb(16_36_31/0.1)]">
        {events.map((e) => {
          const { tone, text } = describe(e, (e.actor && people[e.actor]?.name.split(" ")[0]) || "Someone");
          const { Icon, hue } = TONE[tone];
          return (
            <li key={e.id} className="relative flex items-center gap-3">
              <GlassIcon hue={hue} size={34}>
                <Icon size={16} />
              </GlassIcon>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-snug text-ink">{text}</p>
                <Link href={`/tickets?ticket=SNG-${e.number}`} className="mt-0.5 block truncate text-xs text-ink-3 hover:text-ink hover:underline">
                  SNG-{e.number} · {e.title}
                </Link>
              </div>
              <span className="code-tag shrink-0 pt-0.5 text-[10px] text-ink-3">{ago(e.at, nowMs)}</span>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}
