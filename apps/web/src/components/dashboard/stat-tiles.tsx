import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { flow, kpis } from "@/lib/mock-data";
import { IconAlert, IconArrowDown, IconArrowUp, IconHardHat, IconRoute, IconTicket, IconTimer } from "@/components/icons";
import { Sparkline } from "./sparkline";

/** A stat tile: label above a hairline, the number below. */
function Tile({
  label,
  icon,
  value,
  unit,
  children,
  tone = "default",
  index,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  unit?: string;
  children: ReactNode;
  tone?: "default" | "risk";
  index: number;
}) {
  return (
    <article className="paper-edge rise" style={{ "--i": index } as React.CSSProperties}>
      <div
        className={cn("flex h-full flex-col", tone === "risk" ? "bg-[linear-gradient(170deg,#fdf3e8_0%,var(--color-paper)_60%)]" : "bg-paper")}
      >
        <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-sand-300/60 px-4 sm:px-5">
          <h3 className="eyebrow leading-snug text-ink-2">{label}</h3>
          <span className={cn("grid size-7 shrink-0 place-items-center", tone === "risk" ? "text-risk" : "text-forest-700")}>{icon}</span>
        </div>
        <div className="flex flex-1 flex-col px-4 pt-4 pb-4 sm:px-5 sm:pb-5">
          <p className="flex items-baseline gap-1.5 text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink sm:text-[36px]">
            {value}
            {unit && <span className="text-base font-medium tracking-normal text-ink-3">{unit}</span>}
          </p>
          <div className="mt-auto pt-4">{children}</div>
        </div>
      </div>
    </article>
  );
}

function Delta({ value, suffix, period, upIsGood }: { value: number; suffix?: string; period: string; upIsGood: boolean | null }) {
  const up = value > 0;
  const good = upIsGood === null ? null : up === upIsGood;
  const Arrow = up ? IconArrowUp : IconArrowDown;
  return (
    <p className="flex items-center gap-1 text-xs text-ink-3">
      <span className={cn("inline-flex items-center gap-0.5 font-semibold", good === true && "text-ok", good === false && "text-risk", good === null && "text-ink-2")}>
        <Arrow size={13} strokeWidth={2.2} />
        {up ? "+" : "−"}
        {Math.abs(value)}
        {suffix}
      </span>
      vs {period}
    </p>
  );
}

export function StatTiles() {
  const weeks = kpis.open.trend.map((_, i, a) => (i === a.length - 1 ? "This week" : `${a.length - 1 - i} wk ago`));
  const days = flow.map((d) => `${d.day} ${d.date}`);
  const f = kpis.fieldToday;
  const fieldParts = [
    { label: "done", value: f.done, color: "var(--color-forest-700)" },
    { label: "out now", value: f.enRoute, color: "var(--color-forest-400)" },
    { label: "later", value: f.scheduled, color: "var(--color-sand-400)" },
  ];

  return (
    <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <Tile label="Open tickets" icon={<IconTicket size={19} />} value={String(kpis.open.value)} index={1}>
        <Sparkline values={kpis.open.trend} labels={weeks} ariaLabel="Open tickets at the end of each of the last 12 weeks, rising from 38 to 48" />
        <div className="mt-2">
          <Delta value={kpis.open.delta} period="last week" upIsGood={false} />
        </div>
      </Tile>

      <Tile label="SLAs at risk" icon={<IconTimer size={19} />} value={String(kpis.slaAtRisk.value)} tone="risk" index={2}>
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#8a3f06]">
            <IconAlert size={15} />
            Next breach in <span className="code-tag text-[11px]">{kpis.slaAtRisk.nextBreach}</span>
          </p>
          <p className="text-xs leading-relaxed text-ink-3">Marula Hotel, lines 4–6. Jonah is on the way.</p>
        </div>
      </Tile>

      <Tile label="Field jobs today" icon={<IconHardHat size={19} />} value={String(f.value)} index={3}>
        <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={fieldParts.map((p) => `${p.value} ${p.label}`).join(", ")}>
          {fieldParts.map((p, i) => (
            <span key={p.label} className="grow-right h-full" style={{ flexGrow: p.value, background: p.color, "--i": i } as React.CSSProperties} />
          ))}
        </div>
        <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-3">
          {fieldParts.map((p) => (
            <li key={p.label} className="inline-flex items-center gap-1.5">
              <span className="size-2" style={{ background: p.color }} aria-hidden="true" />
              <span className="font-semibold text-ink-2">{p.value}</span> {p.label}
            </li>
          ))}
        </ul>
      </Tile>

      <Tile label="Km this month" icon={<IconRoute size={19} />} value={kpis.km.value.toLocaleString("en-GB")} unit="km" index={4}>
        <Sparkline values={kpis.km.trend} labels={days} unit=" km" ariaLabel="Road kilometres per day over the last 14 days" />
        <div className="mt-2">
          <Delta value={kpis.km.delta} suffix="%" period="October" upIsGood={null} />
        </div>
      </Tile>
    </section>
  );
}
