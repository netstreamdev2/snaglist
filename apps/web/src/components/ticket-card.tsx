import Link from "next/link";
import { cn } from "@/lib/cn";
import type { Ticket } from "@/lib/mock-data";
import { IconMerge, IconRoute } from "@/components/icons";
import { Avatar, DeskBadge, DeskTag, PriorityMark, SlaChip, StatusChip, Tag } from "@/components/ui/primitives";
import { PrivateTag } from "@/components/tickets/private-picker";

/**
 * A ticket: a plain sharp card with the desk badge on the left, the code and
 * desk above the title, and status chips. `layout="row"` is for lists: from
 * `lg` the chips line up on the right of a single row; on phones it stacks
 * like the card. Depth comes from `card-lift` on the wrapper.
 */
export function TicketCard({
  ticket,
  className,
  style,
  layout = "card",
}: {
  ticket: Ticket;
  className?: string;
  style?: React.CSSProperties;
  layout?: "card" | "row";
}) {
  const row = layout === "row";
  const age = ticket.openedAgo;

  return (
    <div className={cn("card-lift group bg-paper hover:-translate-y-0.5", className)} style={style}>
      <article className={cn("relative flex gap-3.5 p-4 pr-5", row ? "lg:items-center lg:py-3.5" : "min-h-[124px]")} aria-labelledby={`${ticket.id}-title`}>
        <span className="shrink-0">
          <DeskBadge desk={ticket.desk} size={34} />
        </span>

        <div className={cn("flex min-w-0 flex-1 flex-col gap-2", row && "lg:flex-row lg:items-center lg:gap-6")}>
          <div className={cn("flex min-w-0 flex-1 flex-col gap-2", row && "lg:gap-1")}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="code-tag shrink-0 text-[11px] font-semibold text-ink">{ticket.code}</span>
                {ticket.private && <PrivateTag className="h-5 text-[10.5px]" />}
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
              <span className={cn("code-tag shrink-0 text-[10px] text-ink-3", row && "lg:hidden")}>{age}</span>
            </div>

            <h3 id={`${ticket.id}-title`} className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">
              <Link href={`/tickets?ticket=${ticket.code}`} className="outline-none after:absolute after:inset-0 group-hover:underline group-hover:decoration-sand-400 group-hover:underline-offset-4 focus-visible:underline">
                {ticket.title}
              </Link>
            </h3>

            {(ticket.site || ticket.asset) && <p className="truncate text-xs text-ink-3">{[ticket.site, ticket.asset].filter(Boolean).join(" · ")}</p>}
          </div>

          <div className={cn("flex flex-wrap items-center gap-1.5", row ? "pt-1 lg:shrink-0 lg:flex-nowrap lg:justify-end lg:pt-0" : "mt-auto pt-1")}>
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
            <span className={cn("ml-auto flex items-center gap-3", row && "lg:ml-3")}>
              {row && <span className="code-tag hidden w-12 text-right text-[10px] text-ink-3 lg:inline">{age}</span>}
              <Avatar id={ticket.assignee} size={26} />
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}
