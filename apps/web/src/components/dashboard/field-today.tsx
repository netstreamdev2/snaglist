import Link from "next/link";
import { cn } from "@/lib/cn";
import { fieldToday, people, type FieldStop } from "@/lib/mock-data";
import { IconArrowRight, IconCheck, IconNavigate, IconRoute } from "@/components/icons";
import { Avatar, Tag } from "@/components/ui/primitives";
import { Card } from "./card";

const stateMeta: Record<FieldStop["state"], { label: string; tone: "ok" | "neutral" | "risk" | "ghost" }> = {
  done: { label: "Signed off", tone: "ok" },
  on_site: { label: "On site", tone: "neutral" },
  en_route: { label: "On the way", tone: "risk" },
  scheduled: { label: "Later", tone: "ghost" },
};

/** Timeline stops are square, like everything else. */
function Node({ state }: { state: FieldStop["state"] }) {
  if (state === "done")
    return (
      <span className="grid size-6 place-items-center bg-forest-700 text-paper outline-4 outline-paper">
        <IconCheck size={13} strokeWidth={2.6} />
      </span>
    );
  if (state === "en_route")
    return (
      <span className="pulse-risk grid size-6 place-items-center bg-[#fbf0e4] text-risk outline-4 outline-paper">
        <IconNavigate size={13} strokeWidth={2} />
      </span>
    );
  if (state === "on_site")
    return (
      <span className="grid size-6 place-items-center bg-paper outline-4 outline-paper">
        <span className="size-3 border-[3px] border-forest-700" />
      </span>
    );
  return (
    <span className="grid size-6 place-items-center bg-paper outline-4 outline-paper">
      <span className="size-3 border-2 border-dashed border-sand-500" />
    </span>
  );
}

export function FieldToday({ index = 0 }: { index?: number }) {
  const totalKm = fieldToday.reduce((s, f) => s + f.km, 0);
  return (
    <Card
      id="field"
      title="Field today"
      subtitle={`${fieldToday.length} trips · ${totalKm.toFixed(1)} km of road`}
      index={index}
      action={
        <Link href="/field" className="inline-flex items-center gap-1 text-[13px] font-semibold text-forest-700 hover:underline">
          Board <IconArrowRight size={15} />
        </Link>
      }
    >
      <ol className="relative">
        {fieldToday.map((stop, i) => {
          const meta = stateMeta[stop.state];
          return (
            <li key={stop.time + stop.tech} className="relative grid grid-cols-[44px_24px_1fr] gap-x-3 pb-5 last:pb-0">
              {i < fieldToday.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-6 bottom-0 left-[67px] w-[2px]",
                    stop.state === "done" ? "bg-forest-700/70" : "bg-[radial-gradient(circle,var(--color-sand-400)_1px,transparent_1.4px)] bg-[length:2px_6px] bg-repeat-y",
                  )}
                />
              )}
              <span className="code-tag pt-1 text-[11px] text-ink-2">{stop.time}</span>
              <Node state={stop.state} />
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className={cn("text-[13.5px] leading-snug font-semibold", stop.state === "done" ? "text-ink-2" : "text-ink")}>{stop.job}</p>
                  <Tag tone={meta.tone} className="h-5">
                    {meta.label}
                  </Tag>
                </div>
                <p className="mt-0.5 truncate text-xs text-ink-3">
                  {stop.client} · {stop.site}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Avatar id={stop.tech} size={20} />
                    {people[stop.tech].name.split(" ")[0]}
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-3">
                    <IconRoute size={14} className="shrink-0" />
                    <span className="truncate">from {stop.from}</span>
                    <span className="code-tag shrink-0 text-[10.5px] text-ink-2">{stop.km.toFixed(1)} km</span>
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
