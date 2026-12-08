"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import {
  amount,
  archiveStockItem,
  archiveSupplier,
  DELIVERY_STATUS,
  expectedWords,
  loadOps,
  loadStockMoves,
  lowStock,
  moveDelivery,
  moveStock,
  saveDelivery,
  saveStockItem,
  saveSupplier,
  SUPPLIER_KINDS,
  type Delivery,
  type DeliveryStatus,
  type StockItem,
  type StockMove,
  type Supplier,
  type SupplierKind,
} from "@/lib/ops";
import type { OpsPageData, OpsPlace } from "@/lib/server/ops-data";
import { useLive } from "@/components/live/live-data";
import { FilterSelect } from "@/components/ui/filter-select";
import { Avatar } from "@/components/ui/avatar";
import { goCls, goStyle, KitMark, Note, SoftButton, ToneTag } from "@/components/clients/glass-bits";
import { burstFrom, shockwave } from "@/components/tickets/intake/fx";
import { IconAlert, IconBox, IconCheck, IconClose, IconMail, IconPhone, IconPlus, IconSearch, IconTicket, IconVan } from "@/components/icons";

/*
 * The Operations area on the console (2026-12-08): Deliveries, Stock and
 * Suppliers, tabs of the Operations entry beside Sales' Pipeline and
 * Revenue & renewals. Operations and Admins change things; support sessions
 * look only. Everything is live over Realtime. Glass, like the rest of the
 * moved pages: frosted cards, tags not pills, words wrap and never end in "…".
 * The data and its rules: lib/ops.ts (exact copy on the phone) and the
 * migration 20261208160000_operations_area.sql.
 */

type Props = { orgId: string; initial: OpsPageData; readOnly: boolean };

let seq = 0;
/** The page's data, reloaded whenever a supplier, delivery or stock item changes anywhere. */
function useOps(orgId: string, initial: OpsPageData) {
  const [data, setData] = useState(initial);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!version) return;
    let alive = true;
    void loadOps(createClient(), orgId).then((d) => alive && setData((old) => ({ ...old, ...d })));
    return () => {
      alive = false;
    };
  }, [orgId, version]);

  useEffect(() => {
    const sb = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 200);
    };
    const ch = sb.channel(`ops-live:${orgId}:${++seq}`);
    for (const table of ["suppliers", "deliveries", "stock_items"]) ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `org_id=eq.${orgId}` }, later);
    ch.subscribe();
    return () => {
      clearTimeout(timer);
      void sb.removeChannel(ch);
    };
  }, [orgId, reload]);

  return [data, reload] as const;
}

/* ---------- Shared pieces ---------- */

const field = "glass-inset h-11 w-full rounded-xl px-3 text-[14px] text-ink outline-none placeholder:text-ink-3/70 focus:shadow-[0_0_0_2px_var(--color-forest-700)]";

function PageHead({ eyebrow, lead, accent, action }: { eyebrow: string; lead: string; accent: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-[12px] font-semibold tracking-[0.18em] text-ink-3 uppercase [animation:rise_.5s_var(--ease-soft)_both]">{eyebrow}</p>
        <h1 className="font-display mt-1 text-[clamp(32px,3.6vw,46px)] leading-[1.04] font-[420] tracking-[-0.02em] text-ink [animation:rise_.55s_var(--ease-soft)_both]">
          {lead} <span className="display-italic text-forest-700">{accent}</span>
        </h1>
      </div>
      {action}
    </header>
  );
}

function GoButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn(goCls, "h-11 rounded-2xl px-5 text-[14.5px]")} style={goStyle}>
      <IconPlus size={17} strokeWidth={2.2} className="transition-transform duration-500 group-hover:rotate-90" />
      {children}
      <span className="shine" aria-hidden="true" />
    </button>
  );
}

/** A figure that filters the list: lit in its colour when chosen. */
function Tile({ label, value, hue, active, onClick, index, hint }: { label: string; value: number; hue: string; active: boolean; onClick: () => void; index: number; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("glass rise lift grid gap-1 rounded-[22px] px-4 py-3.5 text-left outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]", active && "shadow-[inset_0_0_0_2px_var(--tile)]")}
      style={{ "--i": index, "--tile": hue } as CSSProperties}
    >
      <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-3">
        <span className="size-2 rounded-[3px]" style={{ background: hue }} aria-hidden="true" />
        {label}
      </span>
      <span className="font-mono text-[30px] leading-none font-medium text-ink tabular-nums">{value}</span>
      {hint && <span className="text-[11.5px] text-ink-3">{hint}</span>}
    </button>
  );
}

function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="glass-inset flex h-10 w-full max-w-sm items-center gap-2 rounded-xl px-3 focus-within:shadow-[0_0_0_2px_var(--color-forest-700)]">
      <IconSearch size={15} className="shrink-0 text-ink-3" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none" />
    </label>
  );
}

/** A frosted dialog for the add/change forms. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onClose={onClose} onCancel={onClose} aria-label={title} className="m-auto max-h-[92dvh] w-[min(640px,94vw)] overflow-visible bg-transparent p-0 backdrop:bg-[rgb(10_33_28/0.45)] backdrop:backdrop-blur-sm">
      <div className="glass stage-scroll grid max-h-[92dvh] gap-4 overflow-y-auto rounded-[28px] p-6 [animation:rise_.35s_var(--ease-soft)_both]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-[26px] leading-tight text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-paper">
            <IconClose size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Labelled({ text, children, className }: { text: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("grid gap-1.5", className)}>
      <span className="text-[12px] font-semibold text-ink-3">{text}</span>
      {children}
    </label>
  );
}

function SheetFoot({ busy, error, onSave, saveLabel, onArchive, archiveLabel }: { busy: boolean; error: string | null; onSave: () => void; saveLabel: string; onArchive?: () => void; archiveLabel?: string }) {
  return (
    <>
      {error && <Note tone="breach">{error}</Note>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onSave} disabled={busy} className={cn(goCls, "h-11 rounded-xl px-5 text-[14.5px]")} style={goStyle}>
          {busy ? "Saving…" : saveLabel}
        </button>
        {onArchive && (
          <button type="button" onClick={onArchive} disabled={busy} className="ml-auto h-11 rounded-xl px-4 text-[14px] font-semibold text-breach hover:bg-[#fbe9e6]">
            {archiveLabel}
          </button>
        )}
      </div>
    </>
  );
}

const numOrNull = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const shortDate = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** A row lands: a ring of its colour and a small burst (nothing under reduced motion). */
function land(el: HTMLElement | null, hue: string) {
  shockwave(el, hue, 1.6);
  burstFrom(el, hue, 8);
}

/* ---------- Deliveries ---------- */

type DeliveryView = "open" | "late" | "on_the_way" | "delivered" | "cancelled";

export function DeliveriesBoard({ orgId, initial, readOnly }: Props) {
  const [data, reload] = useOps(orgId, initial);
  const { tickets, nowMs } = useLive();
  const [view, setView] = useState<DeliveryView>("open");
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState<Delivery | "new" | null>(null);

  const suppliers = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const stock = useMemo(() => new Map(data.stock.map((s) => [s.id, s])), [data.stock]);
  const clients = useMemo(() => new Map(data.clients.map((c) => [c.id, c.name])), [data.clients]);
  const ticketsById = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets]);

  const isOpen = (d: Delivery) => d.status === "ordered" || d.status === "on_the_way";
  const isLate = (d: Delivery) => isOpen(d) && Boolean(expectedWords(d.expectedOn, nowMs)?.late);
  const weekAgo = nowMs - 7 * 86_400_000;
  const counts = {
    open: data.deliveries.filter(isOpen).length,
    late: data.deliveries.filter(isLate).length,
    on_the_way: data.deliveries.filter((d) => d.status === "on_the_way").length,
    delivered: data.deliveries.filter((d) => d.status === "delivered" && (d.deliveredAtMs ?? 0) >= weekAgo).length,
  };
  // Tickets paused on someone outside: the other half of "waiting on suppliers".
  const waitingTickets = tickets.filter((t) => t.status === "third_party" && t.waiting?.kind === "third_party");

  const words = q.trim().toLowerCase();
  const shown = data.deliveries
    .filter((d) =>
      view === "open" ? isOpen(d) : view === "late" ? isLate(d) : view === "on_the_way" ? d.status === "on_the_way" : view === "delivered" ? d.status === "delivered" : d.status === "cancelled",
    )
    .filter((d) => !words || [d.what, d.reference, d.supplierId && suppliers.get(d.supplierId)?.name, d.clientId && clients.get(d.clientId), d.ticketId && ticketsById.get(d.ticketId)?.code].filter(Boolean).join(" ").toLowerCase().includes(words))
    .sort((a, b) => {
      if (isOpen(a) && isOpen(b)) {
        const la = isLate(a) ? 0 : 1;
        const lb = isLate(b) ? 0 : 1;
        if (la !== lb) return la - lb;
        return (a.expectedOn ?? "9999").localeCompare(b.expectedOn ?? "9999");
      }
      return (b.deliveredAtMs ?? b.orderedAtMs) - (a.deliveredAtMs ?? a.orderedAtMs);
    });

  return (
    <div className="mx-auto grid max-w-[1480px] gap-5">
      <PageHead eyebrow="Operations · Deliveries" lead="What's on" accent="its way." action={!readOnly && <GoButton onClick={() => setSheet("new")}>Log a delivery</GoButton>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile index={0} label="Waiting for" value={counts.open} hue={DELIVERY_STATUS.ordered.hue} active={view === "open"} onClick={() => setView("open")} hint="Ordered or on the way" />
        <Tile index={1} label="Late" value={counts.late} hue="#b3261e" active={view === "late"} onClick={() => setView("late")} hint="Past the day they promised" />
        <Tile index={2} label="On the way" value={counts.on_the_way} hue={DELIVERY_STATUS.on_the_way.hue} active={view === "on_the_way"} onClick={() => setView("on_the_way")} />
        <Tile index={3} label="Delivered this week" value={counts.delivered} hue={DELIVERY_STATUS.delivered.hue} active={view === "delivered"} onClick={() => setView("delivered")} />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <section aria-label="Deliveries" className="grid gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Search value={q} onChange={setQ} label="Search deliveries" />
            <button type="button" onClick={() => setView(view === "cancelled" ? "open" : "cancelled")} aria-pressed={view === "cancelled"} className={cn("text-[13px] font-semibold underline-offset-4 hover:underline", view === "cancelled" ? "text-forest-700 underline" : "text-ink-3")}>
              {view === "cancelled" ? "Back to open deliveries" : "Show cancelled"}
            </button>
          </div>
          {shown.length === 0 ? (
            <p className="glass rounded-[24px] px-5 py-10 text-center text-[14px] text-ink-3">
              {words ? "Nothing matches." : view === "open" ? "Nothing on order. Log a delivery when you order something, and it waits here until it arrives." : view === "late" ? "Nothing late." : "None here yet."}
            </p>
          ) : (
            <ul className="grid gap-2.5">
              {shown.map((d, i) => (
                <DeliveryRow
                  key={d.id}
                  d={d}
                  index={i}
                  nowMs={nowMs}
                  readOnly={readOnly}
                  supplier={d.supplierId ? suppliers.get(d.supplierId) : undefined}
                  item={d.stockItemId ? stock.get(d.stockItemId) : undefined}
                  client={d.clientId ? clients.get(d.clientId) : undefined}
                  ticket={d.ticketId ? ticketsById.get(d.ticketId) : undefined}
                  onChange={() => setSheet(d)}
                  onMoved={reload}
                />
              ))}
            </ul>
          )}
        </section>

        <WaitingOnSuppliers deliveries={data.deliveries.filter(isOpen)} tickets={waitingTickets} suppliers={data.suppliers} nowMs={nowMs} />
      </div>

      {sheet && <DeliverySheet orgId={orgId} d={sheet === "new" ? null : sheet} data={data} onClose={() => setSheet(null)} onSaved={() => (setSheet(null), reload())} />}
    </div>
  );
}

type LiveTicket = ReturnType<typeof useLive>["tickets"][number];

function DeliveryRow({ d, index, nowMs, readOnly, supplier, item, client, ticket, onChange, onMoved }: { d: Delivery; index: number; nowMs: number; readOnly: boolean; supplier?: Supplier; item?: StockItem; client?: string; ticket?: LiveTicket; onChange: () => void; onMoved: () => void }) {
  const row = useRef<HTMLLIElement>(null);
  const [receiving, setReceiving] = useState(false);
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const st = DELIVERY_STATUS[d.status];
  const expected = d.status === "ordered" || d.status === "on_the_way" ? expectedWords(d.expectedOn, nowMs) : null;

  const move = async (status: DeliveryStatus, receivedBy?: string) => {
    setBusy(true);
    setError(null);
    const err = await moveDelivery(createClient(), d.id, status, receivedBy);
    setBusy(false);
    if (err) return setError(err);
    setReceiving(false);
    land(row.current, DELIVERY_STATUS[status].hue);
    onMoved();
  };

  return (
    <li ref={row} className="glass rise relative overflow-hidden rounded-[22px] py-3.5 pr-4 pl-5" style={{ "--i": Math.min(index, 12) } as CSSProperties}>
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: st.hue }} aria-hidden="true" />
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <ToneTag tone={st.hue}>{st.label}</ToneTag>
            {expected && <span className={cn("text-[12.5px] font-semibold", expected.late ? "text-breach" : "text-ink-3")}>{expected.text}</span>}
            {d.reference && <span className="code-tag text-[11px] text-ink-3">Ref {d.reference}</span>}
          </div>
          <p className="text-[15.5px] leading-snug font-semibold text-ink">{d.what}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
            <span>{supplier ? `From ${supplier.name}` : "No supplier given"}</span>
            {item && d.quantity !== null && (
              <span className="flex items-center gap-1">
                <IconBox size={13} />
                {amount(d.quantity, item.unit)} × {item.name}
              </span>
            )}
            {client && <span>For {client}</span>}
            {ticket && (
              <Link href={`/tickets?ticket=${ticket.code}`} className="flex items-center gap-1 font-mono text-forest-700 hover:underline">
                <IconTicket size={13} />
                {ticket.code}
              </Link>
            )}
            <span>Ordered {shortDate(d.orderedAtMs)}</span>
          </p>
          {d.status === "delivered" && (
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1f7a4d]">
              <IconCheck size={14} />
              {d.deliveredAtMs ? shortDate(d.deliveredAtMs) : "Delivered"} · received by {d.receivedBy}
              {item && d.quantity !== null && " · added to stock"}
            </p>
          )}
          {d.notes && <p className="text-[13px] leading-snug whitespace-pre-line text-ink-2">{d.notes}</p>}
        </div>
        {!readOnly && (d.status === "ordered" || d.status === "on_the_way") && !receiving && (
          <div className="flex flex-wrap items-center gap-1.5">
            {d.status === "ordered" && (
              <SoftButton onClick={() => void move("on_the_way")} disabled={busy}>
                <IconVan size={15} />
                It&apos;s on its way
              </SoftButton>
            )}
            <SoftButton onClick={() => setReceiving(true)} disabled={busy}>
              <IconCheck size={15} />
              Delivered
            </SoftButton>
            <SoftButton onClick={onChange} tone="ink" disabled={busy}>
              Change
            </SoftButton>
          </div>
        )}
      </div>
      {receiving && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2 [animation:rise_.3s_var(--ease-soft)_both]"
          onSubmit={(e) => {
            e.preventDefault();
            void move("delivered", who);
          }}
        >
          <input autoFocus value={who} onChange={(e) => setWho(e.target.value.slice(0, 120))} placeholder="Who received it? (Thandi at reception…)" aria-label="Who received it" className={cn(field, "h-10 max-w-sm flex-1")} />
          <button type="submit" disabled={busy || !who.trim()} className={cn(goCls, "h-10 rounded-xl px-4 text-[13.5px]")} style={goStyle}>
            {busy ? "Saving…" : item && d.quantity !== null ? `Received: add ${amount(d.quantity, item.unit)} to stock` : "Received"}
          </button>
          <button type="button" onClick={() => void move("cancelled")} disabled={busy} className="h-10 rounded-xl px-3 text-[13px] font-semibold text-breach hover:bg-[#fbe9e6]">
            It was cancelled
          </button>
          <button type="button" onClick={() => setReceiving(false)} className="h-10 rounded-xl px-3 text-[13px] font-semibold text-ink-3 hover:bg-paper">
            Not yet
          </button>
        </form>
      )}
      {error && <Note tone="breach" className="mt-3">{error}</Note>}
    </li>
  );
}

/** Everything waiting on someone outside: open deliveries by supplier, and tickets paused on a third party. */
function WaitingOnSuppliers({ deliveries, tickets, suppliers, nowMs }: { deliveries: Delivery[]; tickets: LiveTicket[]; suppliers: Supplier[]; nowMs: number }) {
  // Group by who: a supplier record, or the name typed on a ticket ("Vumatel", "Dell").
  const groups = new Map<string, { name: string; supplier?: Supplier; deliveries: Delivery[]; tickets: LiveTicket[] }>();
  const keyOf = (name: string) => name.trim().toLowerCase();
  for (const s of suppliers) groups.set(keyOf(s.name), { name: s.name, supplier: s, deliveries: [], tickets: [] });
  for (const d of deliveries) {
    const s = d.supplierId ? suppliers.find((x) => x.id === d.supplierId) : undefined;
    const k = s ? keyOf(s.name) : "—";
    if (!groups.has(k)) groups.set(k, { name: "No supplier given", deliveries: [], tickets: [] });
    groups.get(k)!.deliveries.push(d);
  }
  for (const t of tickets) {
    const on = t.waiting?.on?.trim() || "Someone outside";
    const match = suppliers.find((s) => keyOf(on).includes(keyOf(s.name)) || keyOf(s.name).includes(keyOf(on)));
    const k = match ? keyOf(match.name) : keyOf(on);
    if (!groups.has(k)) groups.set(k, { name: on, deliveries: [], tickets: [] });
    groups.get(k)!.tickets.push(t);
  }
  const list = [...groups.values()].filter((g) => g.deliveries.length || g.tickets.length).sort((a, b) => b.tickets.length + b.deliveries.length - (a.tickets.length + a.deliveries.length));
  const days = (ms: number) => Math.max(0, Math.floor((nowMs - ms) / 86_400_000));

  return (
    <section aria-labelledby="waiting-title" className="glass rise grid gap-3 rounded-[28px] p-5" style={{ "--i": 4 } as CSSProperties}>
      <div>
        <h2 id="waiting-title" className="font-display text-[21px] leading-tight text-ink">
          Waiting on suppliers
        </h2>
        <p className="mt-1 text-[12.5px] leading-snug text-ink-3">Open deliveries and tickets paused on someone outside, by who we&apos;re waiting on.</p>
      </div>
      {list.length === 0 ? (
        <p className="py-4 text-[13.5px] text-ink-3">Nobody outside is holding anything up.</p>
      ) : (
        <ul className="grid gap-2">
          {list.map((g) => (
            <li key={g.name} className="glass-inset grid gap-2 rounded-2xl p-3">
              <div className="flex items-center gap-2.5">
                <KitMark id={g.supplier?.id ?? g.name} name={g.name} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] leading-snug font-semibold text-ink">{g.name}</p>
                  <p className="text-[11.5px] text-ink-3">
                    {[g.deliveries.length && `${g.deliveries.length} ${g.deliveries.length === 1 ? "delivery" : "deliveries"}`, g.tickets.length && `${g.tickets.length} ${g.tickets.length === 1 ? "ticket" : "tickets"} paused`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {g.supplier?.phone && (
                  <a href={`tel:${g.supplier.phone}`} aria-label={`Call ${g.name}`} className="grid size-8 place-items-center rounded-[10px] text-forest-700 hover:bg-paper">
                    <IconPhone size={15} />
                  </a>
                )}
              </div>
              {g.tickets.map((t) => (
                <Link key={t.id} href={`/tickets?ticket=${t.code}`} className="flex items-start gap-2 rounded-xl px-2 py-1.5 text-[12.5px] hover:bg-paper">
                  <span className="font-mono text-forest-700">{t.code}</span>
                  <span className="min-w-0 flex-1 leading-snug text-ink">{t.title}</span>
                  <span className="shrink-0 text-ink-3">
                    {t.waiting?.ref ? `Ref ${t.waiting.ref} · ` : ""}
                    {t.waiting ? `${days(t.waiting.sinceMs)}d` : ""}
                  </span>
                </Link>
              ))}
              {g.deliveries.map((d) => {
                const e = expectedWords(d.expectedOn, nowMs);
                return (
                  <p key={d.id} className="flex items-start gap-2 px-2 text-[12.5px]">
                    <IconVan size={14} className="mt-0.5 shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1 leading-snug text-ink">{d.what}</span>
                    {e && <span className={cn("shrink-0", e.late ? "font-semibold text-breach" : "text-ink-3")}>{e.text}</span>}
                  </p>
                );
              })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DeliverySheet({ orgId, d, data, onClose, onSaved }: { orgId: string; d: Delivery | null; data: OpsPageData; onClose: () => void; onSaved: () => void }) {
  const { tickets } = useLive();
  const [what, setWhat] = useState(d?.what ?? "");
  const [supplierId, setSupplierId] = useState(d?.supplierId ?? "none");
  const [reference, setReference] = useState(d?.reference ?? "");
  const [expectedOn, setExpectedOn] = useState(d?.expectedOn ?? "");
  const [clientId, setClientId] = useState(d?.clientId ?? "none");
  const [siteId, setSiteId] = useState(d?.siteId ?? "none");
  const [ticketId, setTicketId] = useState(d?.ticketId ?? "none");
  const [itemId, setItemId] = useState(d?.stockItemId ?? "none");
  const [qty, setQty] = useState(d?.quantity !== null && d?.quantity !== undefined ? String(d.quantity) : "");
  const [notes, setNotes] = useState(d?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sites = data.sites.filter((s) => s.clientId === clientId);
  const openTickets = tickets.filter((t) => !t.closedAtMs || t.id === d?.ticketId).slice(0, 300);
  const pick = (v: string) => (v === "none" ? null : v);

  const save = async () => {
    setBusy(true);
    setError(null);
    const q = itemId === "none" ? null : numOrNull(qty);
    if (itemId !== "none" && (q === null || q <= 0)) {
      setBusy(false);
      return setError("How many are coming for stock?");
    }
    const err = await saveDelivery(
      createClient(),
      orgId,
      { what, supplierId: pick(supplierId), reference: reference || null, expectedOn: expectedOn || null, clientId: pick(clientId), siteId: pick(siteId), ticketId: pick(ticketId), stockItemId: pick(itemId), quantity: q, notes: notes || null },
      d?.id,
    );
    setBusy(false);
    if (err) return setError(err);
    onSaved();
  };

  return (
    <Sheet title={d ? "Change the delivery" : "Log a delivery"} onClose={onClose}>
      <input autoFocus value={what} onChange={(e) => setWhat(e.target.value.slice(0, 300))} placeholder="What's coming? (Two Ubiquiti switches, toner…)" aria-label="What's coming" className={cn(field, "h-12 text-[16px]")} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled text="From">
          <FilterSelect block label="Supplier" value={supplierId} fallback="none" onChange={setSupplierId} options={[{ value: "none", label: "No supplier" }, ...data.suppliers.map((s) => ({ value: s.id, label: s.name }))]} />
        </Labelled>
        <Labelled text="Their reference (order or waybill)">
          <input value={reference} onChange={(e) => setReference(e.target.value.slice(0, 80))} className={field} />
        </Labelled>
        <Labelled text="Expected on">
          <input type="date" value={expectedOn} onChange={(e) => setExpectedOn(e.target.value)} className={field} />
        </Labelled>
        <Labelled text="For a ticket (optional)">
          <FilterSelect block label="Ticket" value={ticketId} fallback="none" onChange={setTicketId} options={[{ value: "none", label: "No ticket" }, ...openTickets.map((t) => ({ value: t.id, label: `${t.code} · ${t.title}`, short: t.code }))]} />
        </Labelled>
        <Labelled text="For a client (optional)">
          <FilterSelect block label="Client" value={clientId} fallback="none" onChange={(v) => (setClientId(v), setSiteId("none"))} options={[{ value: "none", label: "Nobody in particular" }, ...data.clients.map((c: OpsPlace) => ({ value: c.id, label: c.name }))]} />
        </Labelled>
        {clientId !== "none" && sites.length > 0 && (
          <Labelled text="Their site">
            <FilterSelect block label="Site" value={siteId} fallback="none" onChange={setSiteId} options={[{ value: "none", label: "Any site" }, ...sites.map((s) => ({ value: s.id, label: s.name }))]} />
          </Labelled>
        )}
      </div>
      <div className="glass-inset grid gap-3 rounded-2xl p-3 sm:grid-cols-[minmax(0,1fr)_140px]">
        <Labelled text="Goes into stock (optional)">
          <FilterSelect block label="Stock item" value={itemId} fallback="none" onChange={setItemId} options={[{ value: "none", label: "Not for stock" }, ...data.stock.map((s) => ({ value: s.id, label: `${s.name} (${amount(s.onHand, s.unit)} on hand)`, short: s.name }))]} />
        </Labelled>
        {itemId !== "none" && (
          <Labelled text="How many">
            <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, "").slice(0, 10))} className={cn(field, "font-mono")} />
          </Labelled>
        )}
        {itemId !== "none" && <p className="text-[12px] text-ink-3 sm:col-span-2">When it&apos;s marked delivered, these are added to stock by themselves.</p>}
      </div>
      <Labelled text="Notes">
        <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 4000))} rows={3} className={cn(field, "h-auto resize-y py-2.5")} />
      </Labelled>
      <SheetFoot busy={busy} error={error} onSave={() => void save()} saveLabel={d ? "Save changes" : "Log it"} />
    </Sheet>
  );
}

/* ---------- Stock ---------- */

export function StockBoard({ orgId, initial, readOnly }: Props) {
  const [data, reload] = useOps(orgId, initial);
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [sheet, setSheet] = useState<StockItem | "new" | null>(null);
  const suppliers = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s.name])), [data.suppliers]);
  const coming = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data.deliveries) if ((d.status === "ordered" || d.status === "on_the_way") && d.stockItemId && d.quantity) m.set(d.stockItemId, (m.get(d.stockItemId) ?? 0) + d.quantity);
    return m;
  }, [data.deliveries]);

  const low = data.stock.filter(lowStock);
  const words = q.trim().toLowerCase();
  const shown = data.stock
    .filter((i) => !lowOnly || lowStock(i))
    .filter((i) => !words || [i.name, i.sku, i.location, i.supplierId && suppliers.get(i.supplierId)].filter(Boolean).join(" ").toLowerCase().includes(words))
    .sort((a, b) => Number(lowStock(b)) - Number(lowStock(a)) || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto grid max-w-[1480px] gap-5">
      <PageHead eyebrow="Operations · Stock" lead="What's on" accent="the shelf." action={!readOnly && <GoButton onClick={() => setSheet("new")}>Add an item</GoButton>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile index={0} label="Items" value={data.stock.length} hue="#1a4f43" active={!lowOnly} onClick={() => setLowOnly(false)} />
        <Tile index={1} label="Running low" value={low.length} hue="#b45309" active={lowOnly} onClick={() => setLowOnly(true)} hint="At or under the reorder level" />
        <Tile index={2} label="On order" value={coming.size} hue={DELIVERY_STATUS.on_the_way.hue} active={false} onClick={() => setLowOnly(false)} hint="Items with a delivery coming" />
      </div>

      <Search value={q} onChange={setQ} label="Search stock" />
      {shown.length === 0 ? (
        <p className="glass rounded-[24px] px-5 py-10 text-center text-[14px] text-ink-3">{words ? "Nothing matches." : lowOnly ? "Nothing is running low." : "No stock yet. Add the things you keep on the shelf: routers, cable, toner, spares."}</p>
      ) : (
        <ul className="grid gap-2.5">
          {shown.map((i, n) => (
            <StockRow key={i.id} orgId={orgId} i={i} index={n} supplier={i.supplierId ? suppliers.get(i.supplierId) : undefined} coming={coming.get(i.id)} readOnly={readOnly} onChange={() => setSheet(i)} onMoved={reload} />
          ))}
        </ul>
      )}

      {sheet && <StockSheet orgId={orgId} i={sheet === "new" ? null : sheet} suppliers={data.suppliers} onClose={() => setSheet(null)} onSaved={() => (setSheet(null), reload())} />}
    </div>
  );
}

const MOVE_WORDS: Record<StockMove["reason"], string> = { received: "Received", used: "Used", adjusted: "Counted" };

function StockRow({ orgId, i, index, supplier, coming, readOnly, onChange, onMoved }: { orgId: string; i: StockItem; index: number; supplier?: string; coming?: number; readOnly: boolean; onChange: () => void; onMoved: () => void }) {
  const { tickets, people, nowMs } = useLive();
  const row = useRef<HTMLLIElement>(null);
  const [mode, setMode] = useState<StockMove["reason"] | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [ticketId, setTicketId] = useState("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<StockMove[] | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const isLow = lowStock(i);
  const hue = isLow ? "#b45309" : "#1a4f43";

  useEffect(() => {
    if (!showHistory) return;
    let alive = true;
    void loadStockMoves(createClient(), i.id).then((h) => alive && setHistory(h));
    return () => {
      alive = false;
    };
  }, [showHistory, i.id, i.onHand]);

  const open = (m: StockMove["reason"]) => {
    setMode(mode === m ? null : m);
    setQty(m === "adjusted" ? String(i.onHand) : "");
    setNote("");
    setTicketId("none");
    setError(null);
  };
  const save = async () => {
    const n = numOrNull(qty);
    if (n === null) return setError("How many?");
    const delta = mode === "adjusted" ? n - i.onHand : n;
    if (mode === "adjusted" && delta === 0) return setError("That's what's already on hand.");
    setBusy(true);
    setError(null);
    const err = await moveStock(createClient(), orgId, i.id, mode!, delta, note, ticketId === "none" ? null : ticketId);
    setBusy(false);
    if (err) return setError(err === "That didn't save. Try again." && mode === "used" && n > i.onHand ? `There ${i.onHand === 1 ? "is" : "are"} only ${amount(i.onHand, i.unit)} on hand.` : err);
    setMode(null);
    land(row.current, mode === "used" ? "#b45309" : "#1f7a4d");
    onMoved();
  };

  return (
    <li ref={row} className="glass rise relative overflow-hidden rounded-[22px] py-3.5 pr-4 pl-5" style={{ "--i": Math.min(index, 12) } as CSSProperties}>
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: hue }} aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="grid w-28 shrink-0 justify-items-start">
          <span className="font-mono text-[28px] leading-none font-medium tabular-nums" style={{ color: hue }}>
            {amount(i.onHand, "each")}
          </span>
          <span className="text-[11.5px] text-ink-3">{i.unit === "each" ? "on hand" : `${i.unit} on hand`}</span>
        </div>
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[15.5px] leading-snug font-semibold text-ink">{i.name}</p>
            {i.sku && <span className="code-tag text-[11px] text-ink-3">{i.sku}</span>}
            {isLow && (
              <ToneTag tone="#b45309">
                Running low{i.reorderAt !== null ? ` · reorder at ${amount(i.reorderAt, i.unit)}` : ""}
              </ToneTag>
            )}
            {coming !== undefined && <ToneTag tone={DELIVERY_STATUS.on_the_way.hue}>{amount(coming, i.unit)} coming</ToneTag>}
          </div>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
            {i.location && <span>Kept at {i.location}</span>}
            {supplier && <span>From {supplier}</span>}
            {!isLow && i.reorderAt !== null && <span>Reorder at {amount(i.reorderAt, i.unit)}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!readOnly && (
            <>
              <SoftButton onClick={() => open("used")} disabled={busy}>
                Used
              </SoftButton>
              <SoftButton onClick={() => open("received")} disabled={busy}>
                Received
              </SoftButton>
              <SoftButton onClick={() => open("adjusted")} tone="ink" disabled={busy}>
                Count
              </SoftButton>
              <SoftButton onClick={onChange} tone="ink" disabled={busy}>
                Change
              </SoftButton>
            </>
          )}
          <SoftButton onClick={() => setShowHistory((v) => !v)} tone="ink">
            {showHistory ? "Hide history" : "History"}
          </SoftButton>
        </div>
      </div>

      {mode && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 [animation:rise_.3s_var(--ease-soft)_both]"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Labelled text={mode === "used" ? "How many were used" : mode === "received" ? "How many came in" : "How many are there really"} className="w-40">
            <input autoFocus inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, "").slice(0, 10))} className={cn(field, "h-10 font-mono")} />
          </Labelled>
          {mode === "used" && (
            <Labelled text="On a ticket (optional)" className="w-72">
              <FilterSelect block label="Ticket" value={ticketId} fallback="none" onChange={setTicketId} options={[{ value: "none", label: "No ticket" }, ...tickets.filter((t) => !t.closedAtMs).slice(0, 300).map((t) => ({ value: t.id, label: `${t.code} · ${t.title}`, short: t.code }))]} />
            </Labelled>
          )}
          <Labelled text={mode === "adjusted" ? "Why it's different (required)" : "Note (optional)"} className="min-w-48 flex-1">
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} className={cn(field, "h-10")} />
          </Labelled>
          <button type="submit" disabled={busy || !qty} className={cn(goCls, "h-10 rounded-xl px-4 text-[13.5px]")} style={goStyle}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={() => setMode(null)} className="h-10 rounded-xl px-3 text-[13px] font-semibold text-ink-3 hover:bg-paper">
            Cancel
          </button>
        </form>
      )}
      {error && <Note tone="breach" className="mt-3">{error}</Note>}

      {showHistory && (
        <div className="glass-inset mt-3 rounded-2xl p-3 [animation:rise_.3s_var(--ease-soft)_both]">
          {history === null ? (
            <div className="h-10 rounded-xl motion-safe:animate-pulse" />
          ) : history.length === 0 ? (
            <p className="text-[12.5px] text-ink-3">Nothing has come in or gone out yet.</p>
          ) : (
            <ul className="grid gap-1.5">
              {history.map((m) => {
                const t = m.ticketId ? tickets.find((x) => x.id === m.ticketId) : undefined;
                return (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                    <span className={cn("w-14 font-mono font-medium tabular-nums", m.delta > 0 ? "text-[#1f7a4d]" : "text-[#b45309]")}>
                      {m.delta > 0 ? "+" : "−"}
                      {amount(Math.abs(m.delta), "each")}
                    </span>
                    <span className="font-semibold text-ink">{MOVE_WORDS[m.reason]}</span>
                    {m.byUser && (
                      <span className="flex items-center gap-1 text-ink-3">
                        <Avatar id={m.byUser} size={16} />
                        {people[m.byUser]?.name ?? "Someone"}
                      </span>
                    )}
                    {t && (
                      <Link href={`/tickets?ticket=${t.code}`} className="font-mono text-forest-700 hover:underline">
                        {t.code}
                      </Link>
                    )}
                    {m.deliveryId && <span className="text-ink-3">from a delivery</span>}
                    {m.note && <span className="text-ink-2">{m.note}</span>}
                    <span className="ml-auto font-mono text-[11px] text-ink-3">{Math.floor((nowMs - m.atMs) / 86_400_000) < 1 ? "today" : shortDate(m.atMs)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

function StockSheet({ orgId, i, suppliers, onClose, onSaved }: { orgId: string; i: StockItem | null; suppliers: Supplier[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(i?.name ?? "");
  const [sku, setSku] = useState(i?.sku ?? "");
  const [unit, setUnit] = useState(i?.unit ?? "each");
  const [reorderAt, setReorderAt] = useState(i?.reorderAt !== null && i?.reorderAt !== undefined ? String(i.reorderAt) : "");
  const [location, setLocation] = useState(i?.location ?? "");
  const [supplierId, setSupplierId] = useState(i?.supplierId ?? "none");
  const [notes, setNotes] = useState(i?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) return setError(err);
    onSaved();
  };
  return (
    <Sheet title={i ? "Change the item" : "Add a stock item"} onClose={onClose}>
      <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 160))} placeholder="What is it? (TP-Link router, Cat6 cable…)" aria-label="What is it" className={cn(field, "h-12 text-[16px]")} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled text="Code or SKU">
          <input value={sku} onChange={(e) => setSku(e.target.value.slice(0, 60))} className={cn(field, "font-mono")} />
        </Labelled>
        <Labelled text="Counted in">
          <FilterSelect block label="Unit" value={unit} fallback="each" onChange={setUnit} options={["each", "box", "m", "roll", "pack", "litre", "kg"].map((u) => ({ value: u, label: u === "each" ? "Each (one by one)" : u }))} />
        </Labelled>
        <Labelled text="Warn when it's down to">
          <input inputMode="decimal" value={reorderAt} onChange={(e) => setReorderAt(e.target.value.replace(/[^0-9.]/g, "").slice(0, 10))} placeholder="No warning" className={cn(field, "font-mono")} />
        </Labelled>
        <Labelled text="Kept at">
          <input value={location} onChange={(e) => setLocation(e.target.value.slice(0, 120))} placeholder="Store room, van 2…" className={field} />
        </Labelled>
        <Labelled text="Usually from" className="sm:col-span-2">
          <FilterSelect block label="Supplier" value={supplierId} fallback="none" onChange={setSupplierId} options={[{ value: "none", label: "No supplier" }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]} />
        </Labelled>
      </div>
      {!i && <p className="text-[12.5px] text-ink-3">It starts at nothing on hand: record what came in with Received, or log a delivery for it.</p>}
      <Labelled text="Notes">
        <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 2000))} rows={2} className={cn(field, "h-auto resize-y py-2.5")} />
      </Labelled>
      <SheetFoot
        busy={busy}
        error={error}
        saveLabel={i ? "Save changes" : "Add it"}
        onSave={() => void run(() => saveStockItem(createClient(), orgId, { name, sku: sku || null, unit, reorderAt: numOrNull(reorderAt), location: location || null, supplierId: supplierId === "none" ? null : supplierId, notes: notes || null }, i?.id))}
        onArchive={i ? () => void run(() => archiveStockItem(createClient(), i.id)) : undefined}
        archiveLabel="Stop keeping it"
      />
    </Sheet>
  );
}

/* ---------- Suppliers ---------- */

export function SuppliersBoard({ orgId, initial, readOnly }: Props) {
  const [data, reload] = useOps(orgId, initial);
  const { tickets } = useLive();
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState<Supplier | "new" | null>(null);
  const words = q.trim().toLowerCase();
  const kindLabel = (k: SupplierKind) => SUPPLIER_KINDS.find((x) => x.key === k)?.label ?? "Other";
  const waitingOn = (s: Supplier) => tickets.filter((t) => t.status === "third_party" && t.waiting?.on && (t.waiting.on.toLowerCase().includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(t.waiting.on.toLowerCase()))).length;
  const shown = data.suppliers.filter((s) => !words || [s.name, s.contactName, s.email, s.accountRef, kindLabel(s.kind)].filter(Boolean).join(" ").toLowerCase().includes(words));

  return (
    <div className="mx-auto grid max-w-[1480px] gap-5">
      <PageHead eyebrow="Operations · Suppliers" lead="Who we" accent="buy from." action={!readOnly && <GoButton onClick={() => setSheet("new")}>Add a supplier</GoButton>} />
      <Search value={q} onChange={setQ} label="Search suppliers" />
      {shown.length === 0 ? (
        <p className="glass rounded-[24px] px-5 py-10 text-center text-[14px] text-ink-3">{words ? "Nothing matches." : "No suppliers yet. Add who you buy from, your internet providers, vendors and couriers."}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((s, n) => {
            const open = data.deliveries.filter((d) => d.supplierId === s.id && (d.status === "ordered" || d.status === "on_the_way")).length;
            const waiting = waitingOn(s);
            return (
              <li key={s.id} className="glass rise lift grid content-start gap-3 rounded-[24px] p-5" style={{ "--i": Math.min(n, 12) } as CSSProperties}>
                <div className="flex items-start gap-3">
                  <KitMark id={s.id} name={s.name} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[19px] leading-tight text-ink">{s.name}</p>
                    <p className="mt-0.5 text-[12.5px] text-ink-3">
                      {kindLabel(s.kind)}
                      {s.accountRef && <span className="font-mono"> · account {s.accountRef}</span>}
                    </p>
                  </div>
                  {!readOnly && (
                    <SoftButton onClick={() => setSheet(s)} tone="ink" size="sm">
                      Change
                    </SoftButton>
                  )}
                </div>
                {(open > 0 || waiting > 0) && (
                  <div className="flex flex-wrap gap-1.5">
                    {open > 0 && <ToneTag tone={DELIVERY_STATUS.on_the_way.hue}>{open === 1 ? "1 delivery coming" : `${open} deliveries coming`}</ToneTag>}
                    {waiting > 0 && (
                      <ToneTag tone="#b45309">
                        {waiting === 1 ? "1 ticket" : `${waiting} tickets`} waiting on them
                      </ToneTag>
                    )}
                  </div>
                )}
                <div className="grid gap-1 text-[13px]">
                  {s.contactName && <p className="text-ink">{s.contactName}</p>}
                  {s.phone && (
                    <a href={`tel:${s.phone}`} className="flex items-center gap-2 text-forest-700 hover:underline">
                      <IconPhone size={14} />
                      {s.phone}
                    </a>
                  )}
                  {s.email && (
                    <a href={`mailto:${s.email}`} className="flex items-center gap-2 break-all text-forest-700 hover:underline">
                      <IconMail size={14} />
                      {s.email}
                    </a>
                  )}
                  {!s.contactName && !s.phone && !s.email && <p className="flex items-center gap-1.5 text-ink-3"><IconAlert size={14} />No contact details yet.</p>}
                </div>
                {s.notes && <p className="text-[12.5px] leading-snug whitespace-pre-line text-ink-2">{s.notes}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {sheet && <SupplierSheet orgId={orgId} s={sheet === "new" ? null : sheet} onClose={() => setSheet(null)} onSaved={() => (setSheet(null), reload())} />}
    </div>
  );
}

function SupplierSheet({ orgId, s, onClose, onSaved }: { orgId: string; s: Supplier | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(s?.name ?? "");
  const [kind, setKind] = useState<SupplierKind>(s?.kind ?? "supplier");
  const [contactName, setContactName] = useState(s?.contactName ?? "");
  const [phone, setPhone] = useState(s?.phone ?? "");
  const [email, setEmail] = useState(s?.email ?? "");
  const [accountRef, setAccountRef] = useState(s?.accountRef ?? "");
  const [notes, setNotes] = useState(s?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) return setError(err);
    onSaved();
  };
  return (
    <Sheet title={s ? "Change the supplier" : "Add a supplier"} onClose={onClose}>
      <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} placeholder="Company name" aria-label="Company name" className={cn(field, "h-12 text-[16px]")} />
      <div role="radiogroup" aria-label="Kind" className="flex flex-wrap gap-1.5">
        {SUPPLIER_KINDS.map((k) => (
          <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} onClick={() => setKind(k.key)} className={cn("h-9 rounded-xl px-3 text-[13px] font-semibold transition-colors", kind === k.key ? "bg-forest-700 text-paper" : "glass-inset text-ink hover:bg-paper")}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled text="Who we speak to">
          <input value={contactName} onChange={(e) => setContactName(e.target.value.slice(0, 120))} className={field} />
        </Labelled>
        <Labelled text="Our account number with them">
          <input value={accountRef} onChange={(e) => setAccountRef(e.target.value.slice(0, 80))} className={cn(field, "font-mono")} />
        </Labelled>
        <Labelled text="Phone">
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 40))} className={field} />
        </Labelled>
        <Labelled text="Email">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value.slice(0, 200))} className={field} />
        </Labelled>
      </div>
      <Labelled text="Notes (support hours, how to log a fault…)">
        <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 4000))} rows={3} className={cn(field, "h-auto resize-y py-2.5")} />
      </Labelled>
      <SheetFoot
        busy={busy}
        error={error}
        saveLabel={s ? "Save changes" : "Add them"}
        onSave={() => void run(() => saveSupplier(createClient(), orgId, { name, kind, contactName: contactName || null, phone: phone || null, email: email || null, accountRef: accountRef || null, notes: notes || null }, s?.id))}
        onArchive={s ? () => void run(() => archiveSupplier(createClient(), s.id)) : undefined}
        archiveLabel="Archive"
      />
    </Sheet>
  );
}
