import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { activity, type Activity } from "@/lib/mock-data";
import { IconAlert, IconHeadset, IconMerge, IconPin, IconSignature, type IconProps } from "@/components/icons";
import { Card } from "./card";

const kindMeta: Record<Activity["kind"], { Icon: (p: IconProps) => ReactNode; className: string }> = {
  merge: { Icon: IconMerge, className: "bg-[#eceefa] text-desk-dev" },
  call: { Icon: IconHeadset, className: "bg-[#e3f1ea] text-desk-support" },
  checkin: { Icon: IconPin, className: "bg-[#f6eedf] text-[#7d5a1f]" },
  sla: { Icon: IconAlert, className: "bg-[#fbefe3] text-risk" },
  signoff: { Icon: IconSignature, className: "bg-forest-50 text-forest-700" },
};

export function ActivityFeed({ index = 0 }: { index?: number }) {
  return (
    <Card id="activity" title="Activity" subtitle="What changed while you were away" index={index}>
      <ul className="space-y-4">
        {activity.map((a) => {
          const { Icon, className } = kindMeta[a.kind];
          return (
            <li key={a.id} className="flex gap-3">
              <span className={cn("grid size-8 shrink-0 place-items-center", className)}>
                <Icon size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-snug text-ink">{a.text}</p>
                <p className="mt-0.5 text-xs text-ink-3">{a.meta}</p>
              </div>
              <span className="code-tag shrink-0 pt-0.5 text-[10px] text-ink-3">{a.ago}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
