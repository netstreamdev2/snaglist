"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/datetime";
import { kitFor } from "@/lib/kits";
import { localTime } from "@/lib/local-time";
import { monogramOf, type ClientRecord } from "@/lib/client-types";
import { chanceOf, DEAL_STAGE, OPEN_STAGES, rand, yearValue, type Deal, type DealStage } from "@/lib/crm";
import type { Person } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import { archiveDeal, moveDeal, saveDeal } from "@/app/actions/deals";
import { useLive } from "@/components/live/live-data";
import { IconArrowRight, IconCheck, IconChevronRight, IconPlus } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { Odometer } from "@/components/ui/odometer";
import { Field, Sheet, areaCls, fieldCls } from "@/components/clients/client-forms";

/* ─────────────────────────────────────────────────────────────
   The pipeline: every deal from first interest to signed. Four open
   columns (lead → qualified → quote → negotiating), then won and lost.
   Drag a card or use its arrows; losing asks why. Values are a first
   year's worth (monthly × 12), the forecast weighs each by its chance.
   Admins only: it's commercial, like contract values.
   ───────────────────────────────────────────────────────────── */

const BAR: Record<DealStage, string> = { lead: "#9c8661", qualified: "#5e8e7e", quote: "#3b6f61", negotiation: "#1a4f43", won: "#1f7a4d", lost: "#b3261e" };

function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="px-4 py-3.5">
      <p className="print-label text-ink-3">{label}</p>
      <p className={cn("mt-1.5 text-[24px] leading-none font-semibold tracking-[-0.03em] text-ink", tone)}>
        <Odometer value={value} />
      </p>
      {note && <p className="mt-1 text-[11.5px] text-ink-3">{note}</p>}
    </div>
  );
}

function DealCard({ deal, client, owner, onOpen, onMove, nowMs, index }: { deal: Deal; client?: ClientRecord; owner?: Person; onOpen: () => void; onMove: (to: DealStage) => void; nowMs: number; index: number }) {
  const at = OPEN_STAGES.indexOf(deal.stage);
  const late = deal.expectedClose && Date.parse(deal.expectedClose) + 86400000 < nowMs && at >= 0;
  const kit = kitFor(deal.clientId);
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/deal", deal.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="rise group cursor-grab border border-sand-300 bg-paper transition hover:-translate-y-0.5 hover:border-forest-700 hover:shadow-[0_12px_24px_-16px_rgb(10_33_28/0.5)] active:cursor-grabbing"
      style={{ "--i": Math.min(index, 8) } as CSSProperties}
    >
      <button type="button" onClick={onOpen} className="block w-full p-3 text-left">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center font-display text-[10.5px] font-semibold" style={{ background: kit.bg, color: kit.fg }}>
            {monogramOf(client?.name ?? "?")}
          </span>
          <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">{client?.name ?? "A client"}</span>
          {owner && <Avatar id={owner.id} size={20} />}
        </span>
        <span className="mt-1.5 block text-[13.5px] leading-snug font-semibold text-ink">{deal.title}</span>
        <span className="mt-2 flex items-baseline justify-between gap-2">
          <span className="font-mono text-[13px] font-semibold text-ink">
            {rand(deal.valueCents)}
            <span className="font-normal text-ink-3">{deal.billing === "monthly" ? " /mo" : deal.billing === "annual" ? " /yr" : ""}</span>
          </span>
          <span className="font-mono text-[10.5px] text-ink-3">{chanceOf(deal)}%</span>
        </span>
        {deal.expectedClose && at >= 0 && <span className={cn("mt-1 block font-mono text-[10.5px]", late ? "font-semibold text-breach" : "text-ink-3")}>{late ? "overdue · " : "closes "}{deal.expectedClose}</span>}
        {deal.stage === "lost" && deal.lostReason && <span className="mt-1 block text-[11.5px] text-ink-3">“{deal.lostReason}”</span>}
      </button>
      {at >= 0 && (
        <div className="flex border-t border-sand-300/70 opacity-70 transition group-hover:opacity-100">
          <button type="button" disabled={at === 0} onClick={() => onMove(OPEN_STAGES[at - 1]!)} aria-label="Back a stage" className="grid h-8 flex-1 place-items-center text-ink-3 hover:bg-sand-100 hover:text-ink disabled:opacity-30">
            <IconChevronRight size={15} className="rotate-180" />
          </button>
          <button type="button" onClick={() => onMove("lost")} className="h-8 flex-1 border-x border-sand-300/70 text-[11.5px] font-medium text-breach hover:bg-[#fbe9e6]">
            Lost
          </button>
          <button type="button" onClick={() => onMove(at === OPEN_STAGES.length - 1 ? "won" : OPEN_STAGES[at + 1]!)} aria-label={at === OPEN_STAGES.length - 1 ? "Won" : "Forward a stage"} className="grid h-8 flex-1 place-items-center text-forest-700 hover:bg-forest-50">
            {at === OPEN_STAGES.length - 1 ? <IconCheck size={15} /> : <IconChevronRight size={15} />}
          </button>
        </div>
      )}
    </article>
  );
}

function DealSheet({ open, deal, records, staff, onClose, onSaved }: { open: boolean; deal?: Deal; records: ClientRecord[]; staff: Person[]; onClose: () => void; onSaved: (won: boolean, clientId: string | null) => void }) {
  const { viewer } = useLive();
  const [form, setForm] = useState(() => ({
    title: deal?.title ?? "",
    clientId: deal?.clientId ?? "",
    newClient: "",
    contactId: deal?.contactId ?? "",
    stage: (deal?.stage ?? "lead") as DealStage,
    value: deal ? String(deal.valueCents / 100) : "",
    billing: deal?.billing ?? "once",
    probability: deal?.probability != null ? String(deal.probability) : "",
    owner: deal?.owner ?? viewer.id,
    expectedClose: deal?.expectedClose ?? "",
    lostReason: deal?.lostReason ?? "",
    notes: deal?.notes ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const client = records.find((c) => c.id === form.clientId);
  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveDeal({ ...form, id: deal?.id });
      if (!r.ok) return setError(r.error);
      onSaved(form.stage === "won" && deal?.stage !== "won", deal?.clientId ?? (form.clientId || null));
    });
  const archive = () =>
    start(async () => {
      const r = await archiveDeal({ id: deal?.id });
      if (!r.ok) return setError(r.error);
      onSaved(false, null);
    });
  return (
    <Sheet
      open={open}
      eyebrow={deal ? (client?.name ?? "Deal") : "Pipeline"}
      title={deal ? deal.title : "New deal"}
      onClose={onClose}
      footer={
        <div className="grid gap-2">
          {error && <p className="panel-in border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={save} className="h-11 flex-1 bg-forest-700 text-[13.5px] font-semibold text-paper hover:bg-forest-800 disabled:opacity-50">
              {pending ? "Saving…" : deal ? "Save deal" : "Add deal"}
            </button>
            {deal && (
              <button type="button" disabled={pending} onClick={archive} className="h-11 border border-sand-300 px-4 text-[13px] font-medium text-breach hover:border-breach">
                Archive
              </button>
            )}
          </div>
        </div>
      }
    >
      <Field label="What are we selling?" hint="Required">
        <input autoFocus value={form.title} onChange={set("title")} maxLength={140} placeholder="Guest Wi-Fi for the lobby and pool" className={fieldCls} />
      </Field>
      {!deal && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client">
            <select value={form.clientId} onChange={set("clientId")} className={fieldCls}>
              <option value="">A new company…</option>
              {records
                .filter((c) => !c.archived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.status === "prospect" ? " (prospect)" : ""}
                  </option>
                ))}
            </select>
          </Field>
          {!form.clientId && (
            <Field label="New company" hint="Added as a prospect">
              <input value={form.newClient} onChange={set("newClient")} maxLength={120} placeholder="Acme Engineering" className={fieldCls} />
            </Field>
          )}
        </div>
      )}
      {client && client.contacts.length > 0 && (
        <Field label="Talking to">
          <select value={form.contactId} onChange={set("contactId")} className={fieldCls}>
            <option value="">Nobody in particular</option>
            {client.contacts.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
                {k.role ? ` · ${k.role}` : ""}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid gap-1.5">
        <span className="print-label text-ink-2">Stage</span>
        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(DEAL_STAGE) as DealStage[]).map((s) => (
            <button key={s} type="button" aria-pressed={form.stage === s} onClick={() => setForm((f) => ({ ...f, stage: s }))} className={cn("h-10 border text-[12.5px] font-semibold transition", form.stage === s ? "text-paper" : "border-sand-300 bg-paper text-ink hover:border-forest-700")} style={form.stage === s ? { background: BAR[s], borderColor: BAR[s] } : undefined}>
              {DEAL_STAGE[s].label}
            </button>
          ))}
        </div>
      </div>
      {form.stage === "lost" && (
        <Field label="Why was it lost?" hint="Required">
          <input value={form.lostReason} onChange={set("lostReason")} maxLength={500} placeholder="Went with a cheaper provider" className={fieldCls} />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr]">
        <Field label="Value (R)">
          <input value={form.value} onChange={set("value")} inputMode="decimal" placeholder="45 000" className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
        <div className="grid gap-1.5">
          <span className="print-label text-ink-2">Billed</span>
          <div className="grid grid-cols-3 gap-1">
            {(["once", "monthly", "annual"] as const).map((b) => (
              <button key={b} type="button" aria-pressed={form.billing === b} onClick={() => setForm((f) => ({ ...f, billing: b }))} className={cn("h-10 border text-[12px] font-semibold", form.billing === b ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-300 bg-paper text-ink hover:border-forest-700")}>
                {b === "once" ? "Once" : b === "monthly" ? "Monthly" : "Yearly"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Chance %" hint={`Usual: ${DEAL_STAGE[form.stage].chance}`}>
          <input value={form.probability} onChange={(e) => setForm((f) => ({ ...f, probability: e.target.value.replace(/\D/g, "").slice(0, 3) }))} inputMode="numeric" placeholder={String(DEAL_STAGE[form.stage].chance)} className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
        <Field label="Expected close">
          <input type="date" value={form.expectedClose} onChange={set("expectedClose")} className={cn(fieldCls, "px-2 font-mono text-[12.5px]")} />
        </Field>
        <Field label="Owner">
          <select value={form.owner} onChange={set("owner")} className={fieldCls}>
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Notes">
        <textarea rows={4} value={form.notes} onChange={set("notes")} maxLength={4000} className={areaCls} />
      </Field>
    </Sheet>
  );
}

let boardSeq = 0;

export function PipelineBoard({ deals, records, readOnly }: { deals: Deal[]; records: ClientRecord[]; readOnly: boolean }) {
  const router = useRouter();
  const { people, nowMs } = useLive();
  const staff = Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id));
  const [optimistic, setOptimistic] = useState<Record<string, DealStage>>({});
  const [sheet, setSheet] = useState<{ deal?: Deal; key: number } | null>(null);
  const [losing, setLosing] = useState<{ deal: Deal; reason: string } | null>(null);
  const [won, setWon] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<DealStage | null>(null);
  const [, start] = useTransition();
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel(`deals-live:${++boardSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "deals" }, () => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => router.refresh(), 250);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [router]);

  const list = deals.map((d) => (optimistic[d.id] ? { ...d, stage: optimistic[d.id]! } : d));
  const clientOf = (id: string) => records.find((c) => c.id === id);
  const move = (deal: Deal, to: DealStage, reason?: string) => {
    if (readOnly || deal.stage === to) return;
    if (to === "lost" && !reason) return setLosing({ deal, reason: "" });
    setError(null);
    setOptimistic((o) => ({ ...o, [deal.id]: to }));
    start(async () => {
      const r = await moveDeal({ id: deal.id, stage: to, lostReason: reason });
      if (!r.ok) {
        setOptimistic((o) => {
          const n = { ...o };
          delete n[deal.id];
          return n;
        });
        return setError(r.error);
      }
      if (to === "won") setWon(deal.clientId);
      router.refresh();
    });
  };

  const open = list.filter((d) => OPEN_STAGES.includes(d.stage));
  const pipeline = open.reduce((n, d) => n + yearValue(d), 0);
  const forecast = open.reduce((n, d) => n + (yearValue(d) * chanceOf(d)) / 100, 0);
  const yearAgo = nowMs - 365 * 86400000;
  const closedYear = list.filter((d) => d.closedAt && Date.parse(d.closedAt) > yearAgo);
  const wonYear = closedYear.filter((d) => d.stage === "won");
  const winRate = closedYear.length ? Math.round((wonYear.length / closedYear.length) * 100) : null;
  const monthStart = new Date(nowMs);
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const wonMonth = list.filter((d) => d.stage === "won" && d.closedAt && Date.parse(d.closedAt) >= monthStart.getTime());

  const column = (stage: DealStage, items: Deal[], compact = false) => {
    const total = items.reduce((n, d) => n + yearValue(d), 0);
    return (
      <section
        key={stage}
        aria-label={DEAL_STAGE[stage].label}
        onDragOver={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setOver(stage);
        }}
        onDragLeave={() => setOver((o) => (o === stage ? null : o))}
        onDrop={(e) => {
          e.preventDefault();
          setOver(null);
          const id = e.dataTransfer.getData("text/deal");
          const d = list.find((x) => x.id === id);
          if (d) move(d, stage);
        }}
        className={cn("flex min-w-0 flex-col border-t-[3px] bg-sand-50/70 transition-colors", over === stage && "bg-forest-50")}
        style={{ borderTopColor: BAR[stage] }}
      >
        <header className="flex items-baseline justify-between gap-2 px-3 pt-3 pb-2">
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold text-ink">
              {DEAL_STAGE[stage].label} <span className="font-mono text-[11px] text-ink-3">{items.length}</span>
            </p>
            {!compact && <p className="truncate text-[11px] text-ink-3">{DEAL_STAGE[stage].hint}</p>}
          </div>
          <span className="shrink-0 font-mono text-[11px] text-ink-2">{rand(total, true)}</span>
        </header>
        <div className="flex flex-1 flex-col gap-2 px-2 pb-3">
          {items.map((d, i) => (
            <DealCard key={d.id} deal={d} client={clientOf(d.clientId)} owner={d.owner ? people[d.owner] : undefined} nowMs={nowMs} index={i} onOpen={() => !readOnly && setSheet({ deal: d, key: Date.now() })} onMove={(to) => move(d, to)} />
          ))}
          {!items.length && <p className="border border-dashed border-sand-400 px-3 py-5 text-center text-[11.5px] text-ink-3">{readOnly ? "Nothing here" : "Drop a deal here"}</p>}
        </div>
      </section>
    );
  };

  const byClose = (a: Deal, b: Deal) => (a.expectedClose ?? "9999").localeCompare(b.expectedClose ?? "9999") || b.createdAt.localeCompare(a.createdAt);
  const recentClosed = (stage: "won" | "lost") => list.filter((d) => d.stage === stage).sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? "")).slice(0, 8);

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <header className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2 text-ink-3">Records · admins</p>
          <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
            The <span className="display-italic text-forest-700">pipeline.</span>
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-2">Work we&rsquo;re selling, from the first call to signed. Drag a deal between stages, or use its arrows.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/customers" className="inline-flex h-11 items-center gap-2 border border-sand-300 bg-paper px-4 text-sm font-semibold text-ink hover:border-forest-700">
            Customers <IconArrowRight size={16} />
          </Link>
          {!readOnly && (
            <button type="button" onClick={() => setSheet({ key: Date.now() })} className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-sm font-semibold text-paper hover:bg-forest-800">
              <IconPlus size={18} strokeWidth={2} />
              New deal
            </button>
          )}
        </div>
      </header>

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Kpi label="Open pipeline" value={rand(pipeline, true)} note={`${open.length} deal${open.length === 1 ? "" : "s"}, first year's value`} />
        <Kpi label="Forecast" value={rand(forecast, true)} note="Each deal × its chance" tone="text-forest-700" />
        <Kpi label="Won this month" value={rand(wonMonth.reduce((n, d) => n + yearValue(d), 0), true)} note={`${wonMonth.length} deal${wonMonth.length === 1 ? "" : "s"}`} />
        <Kpi label="Win rate · 12 months" value={winRate === null ? "—" : `${winRate}%`} note={`${wonYear.length} won of ${closedYear.length} closed`} />
      </section>

      {won && (
        <p className="panel-in flex flex-wrap items-center gap-3 border-l-2 border-forest-700 bg-forest-50 px-4 py-3 text-[13.5px] text-forest-900">
          <IconCheck size={16} /> Won. {clientOf(won)?.name ?? "They"} {clientOf(won)?.status === "prospect" ? "are now a client." : "are a client."}
          <Link href={`/clients?client=${won}`} className="font-semibold underline underline-offset-4">
            Set up their contract
          </Link>
          <button type="button" onClick={() => setWon(null)} className="ml-auto text-[12px] text-ink-3 hover:text-ink">
            Dismiss
          </button>
        </p>
      )}
      {error && <p className="panel-in border-l-2 border-breach bg-[#fbe9e6] px-4 py-2.5 text-[13px] font-medium text-breach">{error}</p>}

      <div className="rise grid gap-3 [--i:2] md:grid-cols-2 xl:grid-cols-4">{OPEN_STAGES.map((s) => column(s, list.filter((d) => d.stage === s).sort(byClose)))}</div>
      <div className="rise grid gap-3 [--i:3] md:grid-cols-2">
        {column("won", recentClosed("won"), true)}
        {column("lost", recentClosed("lost"), true)}
      </div>

      {sheet && <DealSheet key={sheet.key} open deal={sheet.deal} records={records} staff={staff} onClose={() => setSheet(null)} onSaved={(w, clientId) => {
        setSheet(null);
        if (w && clientId) setWon(clientId);
        router.refresh();
      }} />}

      {losing && (
        <Sheet open eyebrow={losing.deal.title} title="Why was it lost?" onClose={() => setLosing(null)} footer={
          <button type="button" disabled={!losing.reason.trim()} onClick={() => {
            const l = losing;
            setLosing(null);
            move(l.deal, "lost", l.reason);
          }} className="h-11 w-full bg-breach text-[13.5px] font-semibold text-paper disabled:opacity-50">
            Mark as lost
          </button>
        }>
          <p className="text-[13.5px] text-ink-2">A line on why helps the next quote: price, timing, a competitor, no budget.</p>
          <div className="flex flex-wrap gap-1.5">
            {["Price", "Went with a competitor", "No budget this year", "Timing", "No reply"].map((r) => (
              <button key={r} type="button" onClick={() => setLosing({ ...losing, reason: r })} className={cn("h-9 border px-3 text-[12.5px] font-medium", losing.reason === r ? "border-breach bg-[#fbe9e6] text-breach" : "border-sand-300 bg-paper text-ink-2 hover:border-breach")}>
                {r}
              </button>
            ))}
          </div>
          <Field label="Reason">
            <input autoFocus value={losing.reason} onChange={(e) => setLosing({ ...losing, reason: e.target.value })} maxLength={500} className={fieldCls} />
          </Field>
        </Sheet>
      )}
      <p className="sr-only">Last updated {formatWhen(localTime(nowMs), localTime(nowMs))}</p>
    </div>
  );
}
