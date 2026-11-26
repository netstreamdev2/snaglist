import Link from "next/link";
import { cn } from "@/lib/cn";
import type { Ticket } from "@/lib/mock-data";
import { IconMerge, IconRoute } from "@/components/icons";
import { Avatar, DeskBadge, DeskTag, PriorityMark, SlaChip, StatusChip, Tag } from "@/components/ui/primitives";

/**
 * A ticket in a list: a plain sharp card with the desk badge on the left,
 * the code and desk above the title, and status chips along the bottom.
 * Depth comes from `card-lift` on the wrapper.
 */
export function TicketCard({ ticket, className, style }: { ticket: Ticket; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cn("card-lift group bg-paper hover:-translate-y-0.5", className)} style={style}>
      <article className="relative flex min-h-[124px] gap-3.5 p-4 pr-5" aria-labelledby={`${ticket.id}-title`}>
        <span className="shrink-0">
          <DeskBadge desk={ticket.desk} size={34} />
        </span>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="code-tag shrink-0 text-[11px] font-semibold text-ink">{ticket.code}</span>
              <span className="text-sand-500" aria-hidden="true">
                /
              </span>
              <DeskTag desk={ticket.desk} className="shrink-0" />
              {ticket.client && (
                <>
                  <span className="text-sand-500" aria-hidden="true">
                    /
                  </span>
                  <span className="truncate font-medium text-ink-2">{ticket.client}</span>
                </>
              )}
            </div>
            <span className="code-tag shrink-0 text-[10px] text-ink-3">{ticket.openedAgo} ago</span>
          </div>

          <h3 id={`${ticket.id}-title`} className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">
            <Link href="/tickets" className="outline-none after:absolute after:inset-0 group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4 focus-visible:underline">
              {ticket.title}
            </Link>
          </h3>

          {(ticket.site || ticket.asset) && <p className="truncate text-xs text-ink-3">{[ticket.site, ticket.asset].filter(Boolean).join(" · ")}</p>}

          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
            <span className="mr-1">
              <PriorityMark priority={ticket.priority} />
            </span>
            <StatusChip status={ticket.status} />
            {ticket.slaMinutesLeft !== undefined && ticket.slaTotal && ticket.status !== "released" && (
              <SlaChip left={ticket.slaMinutesLeft} total={ticket.slaTotal} />
            )}
            {ticket.km !== undefined && (
              <Tag tone="ghost" icon={<IconRoute size={14} />}>
                {ticket.km.toFixed(1)} km
              </Tag>
            )}
            {ticket.pr && (
              <Tag tone="ghost" icon={<IconMerge size={14} />}>
                PR {ticket.pr}
              </Tag>
            )}
            <span className="ml-auto">
              <Avatar id={ticket.assignee} size={26} />
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}
