"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { isClosed } from "@/lib/mock-data";
import { daysUntil, monogramOf, type ClientContract, type ClientRecord } from "@/lib/client-types";
import { BAND, chanceOf, DEAL_STAGE, healthOf, monthlyOf, OPEN_STAGES, rand, yearValue, type Deal, type HealthBand } from "@/lib/crm";
import { useLive } from "@/components/live/live-data";
import { IconAlert, IconArrowRight, IconCheck } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";

/* ─────────────────────────────────────────────────────────────
   Customers, for management: what we earn every month, what's up for
   renewal, how healthy each client is (and why), who keeps us busiest,
   and what the pipeline should bring in. Every number comes from the
   records the team keeps: contracts, tickets, the relationship log,
   equipment and deals. Admins only.
   ───────────────────────────────────────────────────────────── */

function Kpi({ label, value, note, tone, index }: { label: string; value: string; note?: string; tone?: string; index: number }) {
  return (
    <div className="rise px-4 py-4" style={{ "--i": index } as CSSProperties}>
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
      {note && <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">{note}</p>}
    </div>
  );
}

function Panel({ title, subtitle, children, index, action }: { title: string; subtitle?: string; children: React.ReactNode; index: number; action?: React.ReactNode }) {
  return (
    <section className="paper-edge rise bg-paper p-5" style={{ "--i": index } as CSSProperties}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-[21px] leading-tight font-[460] text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[12.5px] text-ink-3">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const Mark = ({ c, size = 30 }: { c: ClientRecord; size?: number }) => (
  <span aria-hidden="true" className="grid shrink-0 place-items-center font-display font-semibold" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: kitFor(c.id).bg, color: kitFor(c.id).fg }}>
    {monogramOf(c.name)}
  </span>
);

/** The contract in force today (matches the service terms everyone sees). */
const currentOf = (c: ClientRecord): ClientContract | undefined => (c.terms ? c.contracts.find((k) => !k.archived && k.contract === c.terms!.contract && k.startsOn === c.terms!.startsOn) : undefined);

export function CustomersDashboard({ records, deals, lastContact }: { records: ClientRecord[]; deals: Deal[]; lastContact: Record<string, number> }) {
  const { tickets, nowMs } = useLive();
  const [band, setBand] = useState<"all" | HealthBand>("all");
  const [hover, setHover] = useState<string | null>(null);
  const active = records.filter((c) => !c.archived && c.status !== "former");

  const rows = useMemo(
    () =>
      active
        .map((c) => {
          const contract = currentOf(c);
          const mrr = contract ? monthlyOf(contract) : 0;
          const health = healthOf(c, tickets, lastContact[c.id] ?? null, nowMs);
          const mine = tickets.filter((t) => t.clientId === c.id);
          const month = mine.filter((t) => t.createdAtMs && nowMs - t.createdAtMs < 30 * 86400000);
          return { c, contract, mrr, health, open: mine.filter((t) => !isClosed(t.status)).length, month: month.length, monthOpen: month.filter((t) => !isClosed(t.status)).length };
        })
        .sort((a, b) => a.health.score - b.health.score || b.mrr - a.mrr),
    [active, tickets, lastContact, nowMs],
  );

  const mrr = rows.reduce((n, r) => n + r.mrr, 0);
  const renewals = rows
    .filter((r) => r.contract?.endsOn && daysUntil(r.contract.endsOn, nowMs) >= 0 && daysUntil(r.contract.endsOn, nowMs) <= 90)
    .sort((a, b) => a.contract!.endsOn!.localeCompare(b.contract!.endsOn!));
  const atRisk = rows.filter((r) => r.health.band === "risk" || (r.contract?.endsOn && r.contract.renewal !== "auto" && daysUntil(r.contract.endsOn, nowMs) <= 90 && daysUntil(r.contract.endsOn, nowMs) >= 0));
  const revenueAtRisk = atRisk.reduce((n, r) => n + r.mrr, 0);
  const open = deals.filter((d) => OPEN_STAGES.includes(d.stage));
  const forecast = open.reduce((n, d) => n + (yearValue(d) * chanceOf(d)) / 100, 0);
  const busiest = rows.filter((r) => r.month > 0).sort((a, b) => b.month - a.month).slice(0, 8);
  const maxMonth = Math.max(1, ...busiest.map((r) => r.month));
  const stageTotals = OPEN_STAGES.map((s) => {
    const ds = open.filter((d) => d.stage === s);
    return { s, n: ds.length, value: ds.reduce((n, d) => n + yearValue(d), 0), weighted: ds.reduce((n, d) => n + (yearValue(d) * chanceOf(d)) / 100, 0) };
  });
  const maxStage = Math.max(1, ...stageTotals.map((x) => x.value));
  const shown = rows.filter((r) => band === "all" || r.health.band === band);
  const counts = { healthy: rows.filter((r) => r.health.band === "healthy").length, watch: rows.filter((r) => r.health.band === "watch").length, risk: rows.filter((r) => r.health.band === "risk").length };

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Records · admins</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            Our <span className="display-italic text-forest-700">customers.</span>
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-2">What we earn, what&rsquo;s up for renewal, who needs attention and why, and what the pipeline should bring in.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/pipeline" className="inline-flex h-11 items-center gap-2 border border-sand-300 bg-paper px-4 text-sm font-semibold text-ink hover:border-forest-700">
            Pipeline <IconArrowRight size={16} />
          </Link>
          <Link href="/clients" className="inline-flex h-11 items-center gap-2 border border-sand-300 bg-paper px-4 text-sm font-semibold text-ink hover:border-forest-700">
            Clients <IconArrowRight size={16} />
          </Link>
        </div>
      </header>

      <section aria-label="At a glance" className="paper-edge grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-5 lg:divide-x">
        <Kpi index={1} label="Recurring revenue" value={`${rand(mrr, true)}`} note="Per month, from current contracts" />
        <Kpi index={2} label="Active clients" value={String(active.filter((c) => c.status === "active").length)} note={`${active.filter((c) => c.status === "prospect").length} prospects`} />
        <Kpi index={3} label="Up for renewal" value={String(renewals.length)} note={`${rand(renewals.reduce((n, r) => n + r.mrr, 0), true)} a month, next 90 days`} />
        <Kpi index={4} label="Revenue at risk" value={rand(revenueAtRisk, true)} note={`${atRisk.length} client${atRisk.length === 1 ? "" : "s"}: unhealthy, or ending without renewal`} tone={revenueAtRisk ? "text-breach" : undefined} />
        <Kpi index={5} label="Pipeline forecast" value={rand(forecast, true)} note={`${open.length} open deals, weighted by chance`} tone="text-forest-700" />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Panel
          index={2}
          title="Client health"
          subtitle="100 is perfect. Points come off for breaches, missed SLAs, reopened work, faults, silence and expiring contracts."
          action={
            <div role="tablist" className="flex border-b border-sand-300">
              {(["all", "risk", "watch", "healthy"] as const).map((b) => (
                <button key={b} type="button" role="tab" aria-selected={band === b} onClick={() => setBand(b)} className={cn("relative flex h-9 items-center gap-1.5 px-2.5 text-[12.5px] font-medium", band === b ? "text-ink" : "text-ink-3 hover:text-ink")}>
                  {b === "all" ? "All" : BAND[b].label}
                  <span className="font-mono text-[10.5px]">{b === "all" ? rows.length : counts[b]}</span>
                  <span aria-hidden="true" className={cn("absolute inset-x-2 bottom-[-1px] h-[2px] bg-forest-700 transition-transform", band === b ? "scale-x-100" : "scale-x-0")} />
                </button>
              ))}
            </div>
          }
        >
          {shown.length ? (
            <ul className="divide-y divide-sand-300/70">
              {shown.map((r, i) => {
                const b = BAND[r.health.band];
                return (
                  <li key={r.c.id} className="rise" style={{ "--i": Math.min(i, 10) } as CSSProperties}>
                    <Link href={`/clients?client=${r.c.id}`} className="group grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_170px]">
                      <span className="flex min-w-0 items-start gap-3">
                        <Mark c={r.c} />
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{r.c.name}</span>
                          <span className="block text-[11.5px] text-ink-3">
                            {r.open} open · {r.mrr ? `${rand(r.mrr)} /mo` : "no contract"}
                          </span>
                          {r.health.reasons.length > 0 && (
                            <span className="mt-1.5 flex flex-wrap gap-1">
                              {r.health.reasons.slice(0, 4).map((x) => (
                                <span key={x.text} className="border border-sand-300 bg-sand-50 px-1.5 py-0.5 text-[11px] text-ink-2">
                                  {x.text} <span className="font-mono text-ink-3">−{x.points}</span>
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="self-center">
                        <span className="flex items-baseline justify-between">
                          <span className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: b.tone }}>
                            {r.health.band === "healthy" ? <IconCheck size={13} /> : <IconAlert size={13} />}
                            {b.label}
                          </span>
                          <span className="font-mono text-[15px] font-semibold text-ink">{r.health.score}</span>
                        </span>
                        <span className="mt-1.5 block h-2 bg-sand-200" title={`Health ${r.health.score} of 100`}>
                          <span className="grow-right block h-full" style={{ width: `${r.health.score}%`, background: b.tone }} />
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">No clients in this band.</p>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel index={3} title="Up for renewal" subtitle="Contracts ending in the next 90 days.">
            {renewals.length ? (
              <ul className="divide-y divide-sand-300/70">
                {renewals.map((r) => {
                  const left = daysUntil(r.contract!.endsOn!, nowMs);
                  return (
                    <li key={r.c.id} className="flex items-center gap-3 py-2.5">
                      <Mark c={r.c} size={28} />
                      <Link href={`/clients?client=${r.c.id}`} className="min-w-0 flex-1 hover:underline hover:underline-offset-4">
                        <span className="block truncate text-[13.5px] font-semibold text-ink">{r.c.name}</span>
                        <span className="block truncate text-[11.5px] text-ink-3">
                          {r.contract!.contract} · {r.contract!.renewal === "auto" ? "renews itself" : "renew by hand"}
                        </span>
                      </Link>
                      <span className="text-right">
                        <span className={cn("block font-mono text-[12.5px] font-semibold", left <= 30 ? "text-risk" : "text-ink")}>{left}d</span>
                        <span className="block font-mono text-[10.5px] text-ink-3">{r.mrr ? `${rand(r.mrr, true)}/mo` : "—"}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-3">Nothing ends in the next 90 days.</p>
            )}
          </Panel>

          <Panel index={4} title="Who keeps us busy" subtitle="Tickets logged in the last 30 days.">
            {busiest.length ? (
              <ul className="space-y-2">
                {busiest.map((r) => (
                  <li key={r.c.id} className="relative" onMouseEnter={() => setHover(r.c.id)} onMouseLeave={() => setHover(null)}>
                    <Link href={`/clients?client=${r.c.id}`} className="grid grid-cols-[120px_minmax(0,1fr)_32px] items-center gap-3">
                      <span className="truncate text-[12.5px] text-ink-2">{r.c.name}</span>
                      <span className="h-5 bg-sand-100">
                        <span className={cn("grow-right block h-full transition-colors", hover === r.c.id ? "bg-forest-800" : "bg-forest-600")} style={{ width: `${(r.month / maxMonth) * 100}%` }} />
                      </span>
                      <span className="text-right font-mono text-[12px] text-ink">{r.month}</span>
                    </Link>
                    {hover === r.c.id && (
                      <span role="tooltip" className="pointer-events-none absolute -top-9 left-[132px] z-10 border border-sand-300 bg-paper px-2.5 py-1.5 text-[11.5px] whitespace-nowrap text-ink shadow-[0_8px_18px_rgb(16_36_31/0.15)]">
                        {r.month} logged · {r.monthOpen} still open · {r.open} open in all
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-3">No tickets in the last 30 days.</p>
            )}
          </Panel>

          <Panel index={5} title="The pipeline" subtitle="Open deals by stage: first year's value, and what we expect from it." action={<Link href="/pipeline" className="text-[12.5px] font-semibold text-forest-700 hover:underline">Open the board</Link>}>
            <ul className="space-y-3">
              {stageTotals.map((x) => (
                <li key={x.s} className="relative" onMouseEnter={() => setHover(x.s)} onMouseLeave={() => setHover(null)}>
                  <div className="flex items-baseline justify-between text-[12.5px]">
                    <span className="text-ink-2">
                      {DEAL_STAGE[x.s].label} <span className="font-mono text-[11px] text-ink-3">{x.n}</span>
                    </span>
                    <span className="font-mono text-[12px] text-ink">{rand(x.value, true)}</span>
                  </div>
                  <div className="relative mt-1 h-4 bg-sand-100">
                    <span className="grow-right absolute inset-y-0 left-0 bg-forest-200" style={{ width: `${(x.value / maxStage) * 100}%` }} />
                    <span className="grow-right absolute inset-y-0 left-0 bg-forest-700" style={{ width: `${(x.weighted / maxStage) * 100}%` }} />
                  </div>
                  {hover === x.s && (
                    <span role="tooltip" className="pointer-events-none absolute -top-8 right-0 z-10 border border-sand-300 bg-paper px-2.5 py-1.5 text-[11.5px] whitespace-nowrap text-ink shadow-[0_8px_18px_rgb(16_36_31/0.15)]">
                      {x.n} deals · {rand(x.value)} in all · {rand(x.weighted)} expected
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-center gap-4 text-[11.5px] text-ink-3">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 bg-forest-200" /> Value
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 bg-forest-700" /> Expected (× chance)
              </span>
            </p>
          </Panel>
        </div>
      </div>

      <details className="paper-edge bg-paper px-5 py-3 text-[13px]">
        <summary className="cursor-pointer font-medium text-ink-2">The numbers as a table</summary>
        <table className="mt-3 w-full text-left text-[12.5px]">
          <thead className="print-label text-ink-3">
            <tr>
              <th className="py-1.5 font-normal">Client</th>
              <th className="py-1.5 font-normal">Health</th>
              <th className="py-1.5 font-normal">Open</th>
              <th className="py-1.5 font-normal">30 days</th>
              <th className="py-1.5 text-right font-normal">Per month</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sand-300/70">
            {rows.map((r) => (
              <tr key={r.c.id}>
                <td className="py-1.5">{r.c.name}</td>
                <td className="py-1.5 font-mono">
                  {r.health.score} · {BAND[r.health.band].label}
                </td>
                <td className="py-1.5 font-mono">{r.open}</td>
                <td className="py-1.5 font-mono">{r.month}</td>
                <td className="py-1.5 text-right font-mono">{r.mrr ? rand(r.mrr) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
