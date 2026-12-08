"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatDuration, formatWhen } from "@/lib/datetime";
import { localTime } from "@/lib/local-time";
import type { Level, Person } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import {
  ACTIVITY_KIND,
  ASSET_KIND,
  HEALTH,
  daysUntil,
  type ActivityKind,
  type AssetHealth,
  type AssetKind,
  type ClientActivity,
  type ClientContract,
  type ClientRecord,
  type ClientSite,
  type SiteAsset,
} from "@/lib/client-types";
import { archiveAsset, archiveContract, logActivity, saveAsset, saveContract, setFollowUpDone } from "@/app/actions/clients";
import { useLive } from "@/components/live/live-data";
import { rand } from "@/lib/crm";
import { IconCheck, IconChevronDown, IconPhone, IconPin, IconPlus, IconSliders } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { FilterSelect } from "@/components/ui/filter-select";
import { GlassCard, GlassIcon, GlassSegmented, HUE } from "@/components/dashboard/glass";
import { useGlassLook } from "@/components/shell/look-scope";
import { Note, Section, SoftButton, ToneTag, goCls, goStyle } from "./glass-bits";
import { PRIORITY_LOOK, PRIORITY_ORDER } from "@/components/tickets/priority-picker";
import { Field, Sheet, areaCls, fieldCls } from "./client-forms";

/*
 * CRM phase 2 on the client profile: the service they're on (and, for
 * admins, the contract behind it), the relationship log with follow-ups,
 * and the equipment at their sites. In glass with the Clients page
 * (2026-12-07); the sheets stay sharp on pages that haven't moved yet. The database decides who may do what
 * (anyone logs and updates equipment; admins handle contracts and remove).
 */

const money = (cents: number | null) => (cents === null ? "—" : rand(cents));
const PRIO_DESC = [...PRIORITY_ORDER].reverse() as Level[]; // immediate → low

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="note-bad panel-in border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">{text}</p>;
}

/* ── The service (and the contract) ───────────────────────── */

export function ServiceCard({ client, isAdmin, workspaceSla, onContract }: { client: ClientRecord; isAdmin: boolean; workspaceSla: Partial<Record<Level, number>>; onContract: (c?: ClientContract) => void }) {
  const { nowMs } = useLive();
  const t = client.terms;
  const left = t?.endsOn ? daysUntil(t.endsOn, nowMs) : null;
  const current = isAdmin ? client.contracts.find((c) => !c.archived && c.contract === t?.contract && c.startsOn === t?.startsOn) : undefined;
  const others = isAdmin ? client.contracts.filter((c) => c !== current && !c.archived) : [];
  const ends = t?.endsOn ? `${t.endsOn}${left !== null ? (left < 0 ? " · ended" : ` · ${left} day${left === 1 ? "" : "s"}`) : ""}` : "Until cancelled";
  const terms: { label: string; value: string; mono?: boolean; warn?: boolean }[] = t
    ? [
        { label: "Support hours", value: t.supportHours ?? "Office hours" },
        { label: t.endsOn ? "Ends" : "Runs", value: ends, mono: true, warn: left !== null && left <= 30 },
        { label: "Renewal", value: t.renewal === "auto" ? "Renews itself" : t.renewal === "manual" ? "Renew by hand" : "Doesn't renew" },
        ...(current ? [{ label: "Value · admins", value: `${money(current.valueCents)} / ${current.billing === "monthly" ? "month" : current.billing === "annual" ? "year" : "once"}`, mono: true }] : []),
      ]
    : [];
  return (
    <Section
      id="service"
      index={1}
      title="Service"
      meta={t ? t.contract : "No contract"}
      action={
        isAdmin && (
          <SoftButton onClick={() => onContract(current)}>
            {current ? <IconSliders size={14} /> : <IconPlus size={14} strokeWidth={2.2} />}
            {current ? "Edit contract" : "Add a contract"}
          </SoftButton>
        )
      }
    >
      {t ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="grid content-start gap-2.5">
            <dl className="grid grid-cols-2 gap-2">
              {terms.map((x) => (
                <div key={x.label} className="glass-inset rounded-2xl px-3.5 py-3">
                  <dt className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">{x.label}</dt>
                  <dd className={cn("mt-1 text-[13.5px] leading-snug", x.mono && "font-mono text-[12.5px]", x.warn ? "font-semibold text-risk" : "text-ink")}>{x.value}</dd>
                </div>
              ))}
            </dl>
            {left !== null && left >= 0 && left <= 60 && <Note tone="risk">{t.renewal === "auto" ? `Renews in ${left} days.` : `Ends in ${left} days: talk to them about renewing.`}</Note>}
          </div>
          <div>
            <p className="mb-2 text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">SLA for their tickets</p>
            <ul className="glass-inset grid rounded-2xl px-1.5 py-1">
              {PRIO_DESC.map((p) => {
                const own = t.slaMinutes[p];
                const base = workspaceSla[p];
                const tone = PRIORITY_LOOK[p].tone;
                return (
                  <li key={p} className="flex items-center gap-2.5 rounded-xl px-2.5 py-[7px] text-[13px] transition-colors hover:bg-paper/80">
                    <span className="size-2 rounded-full" style={{ background: tone, boxShadow: `0 0 0 3px color-mix(in oklab, ${tone} 16%, transparent)` }} aria-hidden="true" />
                    <span className="flex-1 text-ink-2">{PRIORITY_LOOK[p].label}</span>
                    {own && base && own !== base && <span className="font-mono text-[10.5px] text-ink-3 line-through">{formatDuration(base)}</span>}
                    <span className={cn("font-mono text-[12.5px]", own ? "font-semibold text-forest-800" : "text-ink-3")}>{formatDuration(own ?? base ?? 0)}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11.5px] leading-snug text-ink-3">Bold times come from their contract; the rest are the workspace&rsquo;s.</p>
          </div>
        </div>
      ) : (
        <p className="text-[13.5px] text-ink-3">No contract on file: their tickets use the workspace&rsquo;s SLA times. {isAdmin ? "Add one to set their support hours and SLA." : ""}</p>
      )}
      {others.length > 0 && (
        <details className="glass-inset group mt-4 rounded-2xl px-4 py-3 text-[13px]">
          <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink-2 [&::-webkit-details-marker]:hidden">
            <span>
              Other contracts <span className="code-tag text-[11px] text-ink-3">· {others.length}</span>
            </span>
            <IconChevronDown size={14} className="text-ink-3 transition-transform duration-300 group-open:rotate-180" />
          </summary>
          <ul className="mt-2 grid gap-0.5">
            {others.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onContract(c)} className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-paper/80 hover:text-forest-700">
                  <span>{c.contract}</span>
                  <span className="font-mono text-[11.5px] text-ink-3">
                    {c.startsOn} → {c.endsOn ?? "open"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

export function ContractSheet({ open, client, contract, onClose }: { open: boolean; client: ClientRecord; contract?: ClientContract; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(() => ({
    name: contract?.contract ?? `Managed services ${new Date().getFullYear()}`,
    startsOn: contract?.startsOn ?? new Date().toISOString().slice(0, 10),
    endsOn: contract?.endsOn ?? "",
    renewal: contract?.renewal ?? "manual",
    value: contract?.valueCents != null ? String(contract.valueCents / 100) : "",
    billing: contract?.billing ?? "monthly",
    supportHours: contract?.supportHours ?? "",
    notes: contract?.notes ?? "",
  }));
  const [sla, setSla] = useState<Record<string, string>>(() => Object.fromEntries(PRIO_DESC.map((p) => [p, contract?.slaMinutes[p] ? String(contract.slaMinutes[p]) : ""])));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveContract({ ...form, sla, id: contract?.id, clientId: client.id });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  const archive = () =>
    start(async () => {
      const r = await archiveContract({ id: contract?.id });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  const seg = (k: "renewal" | "billing", opts: [string, string][]) => (
    <div className="grid grid-cols-3 gap-1.5">
      {opts.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={form[k] === v} onClick={() => setForm((f) => ({ ...f, [k]: v }))} className={cn("choice h-10 border text-[12.5px] font-semibold transition", form[k] === v ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-300 bg-paper text-ink hover:border-forest-700")}>
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <Sheet
      open={open}
      eyebrow={client.name}
      title={contract ? "Edit contract" : "Add a contract"}
      onClose={onClose}
      footer={
        <div className="grid gap-2">
          <ErrorLine text={error} />
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={save} className="go h-11 flex-1 bg-forest-700 text-[13.5px] font-semibold text-paper hover:bg-forest-800 disabled:opacity-50">
              {pending ? "Saving…" : contract ? "Save contract" : "Add contract"}
            </button>
            {contract && (
              <button type="button" disabled={pending} onClick={archive} className="alt h-11 border border-sand-300 px-4 text-[13px] font-medium text-breach hover:border-breach">
                Archive
              </button>
            )}
          </div>
        </div>
      }
    >
      <Field label="Name" hint="Required">
        <input autoFocus value={form.name} onChange={set("name")} maxLength={120} className={fieldCls} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts">
          <input type="date" value={form.startsOn} onChange={set("startsOn")} className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
        <Field label="Ends" hint="Empty: until cancelled">
          <input type="date" value={form.endsOn} onChange={set("endsOn")} className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
      </div>
      <div className="grid gap-1.5">
        <span className="print-label text-ink-2">Renewal</span>
        {seg("renewal", [
          ["auto", "Renews itself"],
          ["manual", "By hand"],
          ["none", "Doesn't renew"],
        ])}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr]">
        <Field label="Value (R)" hint="Admins only">
          <input value={form.value} onChange={set("value")} inputMode="decimal" placeholder="12 500" className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
        <div className="grid gap-1.5">
          <span className="print-label text-ink-2">Billed</span>
          {seg("billing", [
            ["monthly", "Monthly"],
            ["annual", "Yearly"],
            ["once", "Once"],
          ])}
        </div>
      </div>
      <Field label="Support hours">
        <input value={form.supportHours} onChange={set("supportHours")} maxLength={80} list="support-hours" placeholder="24/7, or Mon–Fri 08:00–17:00" className={fieldCls} />
        <datalist id="support-hours">
          <option value="24/7" />
          <option value="Mon–Fri 08:00–17:00" />
          <option value="Mon–Sat 07:00–19:00" />
        </datalist>
      </Field>
      <div className="grid gap-1.5">
        <span className="flex items-baseline justify-between">
          <span className="print-label text-ink-2">Their SLA, in minutes</span>
          <span className="text-[11px] text-ink-3">Empty: the workspace&rsquo;s time</span>
        </span>
        <div className="grid grid-cols-5 gap-1.5">
          {PRIO_DESC.map((p) => (
            <label key={p} className="grid gap-1">
              <span className="font-mono text-[9.5px] tracking-wide uppercase" style={{ color: PRIORITY_LOOK[p].tone }}>
                {PRIORITY_LOOK[p].label}
              </span>
              <input value={sla[p] ?? ""} onChange={(e) => setSla((s) => ({ ...s, [p]: e.target.value.replace(/\D/g, "") }))} inputMode="numeric" placeholder="—" className={cn(fieldCls, "px-2 text-center font-mono text-[13px]")} />
            </label>
          ))}
        </div>
        <p className="text-[11.5px] text-ink-3">New tickets for this client use these while the contract is current; re-prioritised tickets too.</p>
      </div>
      <Field label="Notes">
        <textarea rows={3} value={form.notes} onChange={set("notes")} maxLength={2000} className={areaCls} />
      </Field>
    </Sheet>
  );
}

/* ── The relationship log ────────────────────────────────── */

type ActRow = Record<string, unknown>;
const toActivity = (r: ActRow): ClientActivity => ({
  id: r.id as string,
  clientId: r.client_id as string,
  contactId: (r.contact_id as string | null) ?? null,
  ticketId: (r.ticket_id as string | null) ?? null,
  kind: r.kind as ActivityKind,
  direction: (r.direction as "in" | "out" | null) ?? null,
  summary: r.summary as string,
  body: (r.body as string) ?? "",
  happenedAt: r.happened_at as string,
  followUpAt: (r.follow_up_at as string | null) ?? null,
  followUpOwner: (r.follow_up_owner as string | null) ?? null,
  followUpDoneAt: (r.follow_up_done_at as string | null) ?? null,
  createdBy: (r.created_by as string | null) ?? null,
});

let feedSeq = 0;

/** The client's activities, live. */
function useActivities(clientId: string) {
  const [state, setState] = useState<{ id: string; list: ClientActivity[] }>({ id: "", list: [] });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    createClient()
      .from("client_activities")
      .select("*")
      .eq("client_id", clientId)
      .order("happened_at", { ascending: false })
      .limit(100)
      .then(({ data }) => alive && setState({ id: clientId, list: ((data ?? []) as ActRow[]).map(toActivity) }));
    return () => {
      alive = false;
    };
  }, [clientId, version]);
  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel(`client-activities:${clientId}:${++feedSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_activities", filter: `client_id=eq.${clientId}` }, () => setVersion((v) => v + 1))
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [clientId]);
  return { list: state.id === clientId ? state.list : [], reload: () => setVersion((v) => v + 1) };
}

/** Quick follow-up choices: tomorrow 09:00, in 3 days, next week. */
function inDays(days: number, nowMs: number) {
  const d = new Date(nowMs + days * 86400000);
  d.setHours(9, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
}

export function RelationshipLog({ client, people, readOnly }: { client: ClientRecord; people: Person[]; readOnly: boolean }) {
  const { tickets, viewer, now, nowMs } = useLive();
  const { list, reload } = useActivities(client.id);
  const [kind, setKind] = useState<ActivityKind>("call");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [contactId, setContactId] = useState<string>(client.contacts.find((k) => k.isPrimary)?.id ?? "");
  const [ticketId, setTicketId] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [owner, setOwner] = useState(viewer.id);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const theirTickets = tickets.filter((t) => t.clientId === client.id).slice(0, 30);
  const contactName = (cid: string | null) => client.contacts.find((k) => k.id === cid)?.name;
  const box = useRef<HTMLInputElement>(null);

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await logActivity({ clientId: client.id, kind, direction, summary, body, contactId, ticketId, followUpAt: followUpAt ? new Date(followUpAt).toISOString() : null, followUpOwner: owner });
      if (!r.ok) return setError(r.error);
      setSummary("");
      setBody("");
      setFollowUpAt("");
      setTicketId("");
      setMore(false);
      reload();
      box.current?.focus();
    });
  const tick = (a: ClientActivity) =>
    start(async () => {
      const r = await setFollowUpDone({ id: a.id, done: !a.followUpDoneAt });
      if (!r.ok) setError(r.error);
      reload();
    });

  const open = list.filter((a) => a.followUpAt && !a.followUpDoneAt);
  const withOptions = [{ value: "", label: "Nobody in particular" }, ...client.contacts.map((k) => ({ value: k.id, label: k.name }))];
  const ownerOptions = people.map((p) => ({ value: p.id, label: p.id === viewer.id ? `Me (${p.name})` : p.name }));
  const ticketOptions = [{ value: "", label: "No ticket" }, ...theirTickets.map((t) => ({ value: t.id, label: `${t.code} · ${t.title}`, short: t.code }))];
  return (
    <Section id="relationship" index={3} title="Relationship" meta={`${list.length} logged${open.length ? ` · ${open.length} follow-up${open.length === 1 ? "" : "s"} open` : ""}`}>
      {!readOnly && (
        <div className="glass-inset mb-5 grid gap-3 rounded-[20px] p-3.5 transition-shadow focus-within:shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_0_0_1.5px_rgb(26_79_67/0.5),0_16px_30px_-20px_var(--color-forest-700)]">
          <div className="flex flex-wrap items-center gap-2">
            <GlassSegmented label="What it was" value={kind} onChange={setKind} options={(Object.keys(ACTIVITY_KIND) as ActivityKind[]).map((k) => ({ value: k, label: ACTIVITY_KIND[k].label, dot: ACTIVITY_KIND[k].tone }))} />
            {(kind === "call" || kind === "email") && (
              <GlassSegmented
                label="Who reached whom"
                value={direction}
                onChange={setDirection}
                options={[
                  { value: "in", label: "They reached us" },
                  { value: "out", label: "We reached them" },
                ]}
                className="pop-in ml-auto"
              />
            )}
          </div>
          <div className="flex gap-2">
            <input
              ref={box}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && summary.trim().length >= 2 && submit()}
              maxLength={200}
              aria-label="What happened"
              placeholder={kind === "call" ? "Asked about upgrading the Wi-Fi in the lobby" : kind === "meeting" ? "Quarterly review with the practice manager" : kind === "visit" ? "Walked the site with the facilities team" : kind === "email" ? "Sent the renewal quote" : "Prefers calls after 10:00"}
              className={cn(fieldCls, "h-11 flex-1")}
            />
            <button type="button" disabled={pending || summary.trim().length < 2} onClick={submit} className={cn(goCls, "h-11 shrink-0 rounded-xl px-5 text-[13.5px]")} style={goStyle}>
              {pending ? "Saving…" : "Log it"}
              <span className="shine" aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[12.5px]">
            {client.contacts.length > 0 && <FilterSelect label="With" value={contactId} fallback="" onChange={setContactId} options={withOptions} />}
            <span className="ml-1 text-ink-3">Follow up</span>
            {[
              ["Tomorrow", 1],
              ["In 3 days", 3],
              ["Next week", 7],
            ].map(([label, d]) => {
              const v = inDays(d as number, nowMs);
              const on = followUpAt === v;
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFollowUpAt(on ? "" : v)}
                  className={cn("h-9 rounded-xl px-3 text-[12.5px] font-medium transition-[background-color,box-shadow,color,translate] duration-300 hover:-translate-y-px", on ? "bg-forest-50 text-forest-800 shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]" : "bg-paper/70 text-ink-2 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)] hover:bg-paper")}
                >
                  {label}
                </button>
              );
            })}
            <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="ml-auto inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-[12.5px] font-semibold text-forest-700 transition hover:bg-forest-50">
              {more ? "Less" : "More"}
              <IconChevronDown size={14} className={cn("transition-transform duration-300", more && "rotate-180")} />
            </button>
          </div>
          {more && (
            <div className="panel-in grid gap-3 sm:grid-cols-2">
              <Field label="Details" className="sm:col-span-2">
                <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} className={areaCls} />
              </Field>
              <Field label="Follow up on">
                <input type="datetime-local" value={followUpAt} onChange={(e) => setFollowUpAt(e.target.value)} className={cn(fieldCls, "font-mono text-[12.5px]")} />
              </Field>
              <div className="grid gap-1.5">
                <span className="print-label text-ink-2">Who follows up</span>
                <FilterSelect block label="Who follows up" value={owner} fallback={viewer.id} onChange={setOwner} options={ownerOptions} />
              </div>
              {theirTickets.length > 0 && (
                <div className="grid gap-1.5 sm:col-span-2">
                  <span className="print-label text-ink-2">About a ticket</span>
                  <FilterSelect block label="About a ticket" value={ticketId} fallback="" onChange={setTicketId} options={ticketOptions} />
                </div>
              )}
            </div>
          )}
          <ErrorLine text={error} />
        </div>
      )}

      {list.length ? (
        <ol className="grid gap-3.5">
          {list.map((a, i) => {
            const look = ACTIVITY_KIND[a.kind];
            const due = a.followUpAt && !a.followUpDoneAt ? new Date(a.followUpAt).getTime() : null;
            const late = due !== null && due < nowMs;
            const mine = a.followUpOwner === viewer.id || a.createdBy === viewer.id || viewer.isAdmin;
            const ticket = a.ticketId ? tickets.find((t) => t.id === a.ticketId) : undefined;
            const done = Boolean(a.followUpDoneAt);
            return (
              <li key={a.id} className="rise flex gap-3" style={{ "--i": Math.min(i, 10) } as CSSProperties}>
                <span className="mt-0.5 grid h-[22px] w-[68px] shrink-0 place-items-center rounded-lg font-mono text-[9.5px] font-semibold tracking-wide text-paper uppercase" style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${look.tone} 78%, white), ${look.tone})`, boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.25), 0 6px 14px -8px ${look.tone}` }}>
                  {look.label}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] leading-snug">
                    <span className="font-semibold text-ink">{a.summary}</span>
                    {a.direction && <span className="text-ink-3"> · {a.direction === "in" ? "they reached us" : "we reached them"}</span>}
                  </p>
                  {a.body && <p className="mt-0.5 text-[12.5px] leading-relaxed whitespace-pre-line text-ink-2">{a.body}</p>}
                  <p className="code-tag mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] text-ink-3">
                    {a.createdBy && <Avatar id={a.createdBy} size={16} />}
                    <span>{people.find((p) => p.id === a.createdBy)?.name.split(" ")[0] ?? "Someone"}</span>
                    <span>· {formatWhen(localTime(a.happenedAt), now)}</span>
                    {contactName(a.contactId) && <span>· with {contactName(a.contactId)}</span>}
                    {ticket && (
                      <Link href={`/tickets?ticket=${ticket.code}`} className="rounded-sm text-forest-700 hover:underline">
                        · {ticket.code}
                      </Link>
                    )}
                  </p>
                  {a.followUpAt && (
                    <div
                      className={cn("mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl py-1 pr-2.5 text-[12px] transition-colors", mine && !readOnly ? "pl-1" : "pl-2.5", done ? "bg-paper/50 text-ink-3" : late ? "bg-[#fbe9e6]/90 text-breach shadow-[inset_0_0_0_1px_rgb(179_38_30/0.22)]" : "bg-forest-50/90 text-forest-800 shadow-[inset_0_0_0_1px_rgb(26_79_67/0.16)]")}
                    >
                      {mine && !readOnly ? (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={done}
                          aria-label="Done"
                          onClick={() => tick(a)}
                          className={cn("grid size-[22px] place-items-center rounded-[7px] transition-[background-color,box-shadow,transform] duration-300 active:scale-90", done ? "bg-forest-700 text-paper" : "bg-paper shadow-[inset_0_0_0_1.5px_currentColor] hover:bg-forest-50")}
                        >
                          {done && <IconCheck size={13} strokeWidth={2.4} className="pop-in" />}
                        </button>
                      ) : null}
                      <span className={cn(done && "line-through")}>Follow up {formatWhen(localTime(a.followUpAt), now)}</span>
                      {a.followUpOwner && <span className="text-ink-3">· {people.find((p) => p.id === a.followUpOwner)?.name.split(" ")[0] ?? "someone"}</span>}
                      {late && !done && <span className="font-semibold">· overdue</span>}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-[13.5px] text-ink-3">Nothing logged yet. Every call, meeting and visit with them goes here, so the next person knows the story.</p>
      )}
    </Section>
  );
}

/* ── Equipment ───────────────────────────────────────────── */

export function HealthTag({ health }: { health: AssetHealth }) {
  const h = HEALTH[health];
  return (
    <span className="print-label inline-flex h-6 shrink-0 items-center gap-1.5 border px-1.5" style={{ borderColor: h.tone, color: h.tone }}>
      <span className="size-1.5" style={{ background: h.tone }} />
      {h.label}
    </span>
  );
}

/** One site's equipment as rows: health, name, model and serial, warranty. Rounded on glass pages, sharp on the rest. */
export function AssetRows({ assets, onEdit }: { assets: SiteAsset[]; onEdit?: (a: SiteAsset) => void }) {
  const { nowMs } = useLive();
  const glass = useGlassLook();
  if (!assets.length) return <p className={cn("py-2 text-[12.5px] text-ink-3", glass && "px-3")}>No equipment recorded yet.</p>;
  return (
    <ul className={glass ? "grid gap-0.5" : "divide-y divide-sand-300/70"}>
      {assets.map((a) => {
        const warranty = a.warrantyUntil ? daysUntil(a.warrantyUntil, nowMs) : null;
        const tone = HEALTH[a.health].tone;
        return (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => onEdit?.(a)}
              disabled={!onEdit}
              className={cn("group flex w-full items-start gap-3 py-2.5 text-left disabled:cursor-default", glass && "rounded-xl px-3 outline-none transition-colors enabled:hover:bg-paper/85 focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]")}
            >
              <span
                className={cn("mt-1 size-2.5 shrink-0", glass && "rounded-full transition-transform duration-300 group-enabled:group-hover:scale-125")}
                style={{ background: tone, boxShadow: glass ? `0 0 0 3px color-mix(in oklab, ${tone} 18%, transparent)` : undefined }}
                aria-label={HEALTH[a.health].label}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13.5px] font-semibold text-ink">{a.name}</span>
                  <span className="font-mono text-[10px] tracking-wide text-ink-3 uppercase">{ASSET_KIND[a.kind]}</span>
                </span>
                <span className={cn("block font-mono text-[11px] text-ink-3", glass ? "break-words" : "truncate")}>{[a.makeModel, a.serial ? `S/N ${a.serial}` : null].filter(Boolean).join(" · ") || "No model or serial"}</span>
                {a.notes && <span className="mt-0.5 block text-[12px] text-ink-2">{a.notes}</span>}
              </span>
              <span className="shrink-0 text-right font-mono text-[10.5px] leading-tight">
                {warranty !== null && <span className={cn("block", warranty < 0 ? "text-risk" : "text-ink-3")}>{warranty < 0 ? "out of warranty" : `warranty ${warranty < 60 ? `${warranty}d` : warranty < 730 ? `${Math.round(warranty / 30)} mo` : `${Math.round(warranty / 365)} yr`}`}</span>}
                {a.lastServiceOn && <span className="block text-ink-3">serviced {a.lastServiceOn}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function EquipmentSection({ client, canAdd, onAsset }: { client: ClientRecord; canAdd: boolean; onAsset: (site: ClientSite, asset?: SiteAsset) => void }) {
  const all = client.sites.flatMap((s) => s.assets);
  const faults = all.filter((a) => a.health === "fault").length;
  const watch = all.filter((a) => a.health === "watch").length;
  return (
    <Section id="equipment" index={4} title="What we look after" meta={`${all.length} item${all.length === 1 ? "" : "s"}${faults ? ` · ${faults} faulty` : ""}${watch ? ` · ${watch} on watch` : ""}`}>
      {client.sites.length === 0 && <p className="text-[13.5px] text-ink-3">Add a site first; equipment lives at a site.</p>}
      <div className="grid gap-4">
        {client.sites.map((s) => (
          <div key={s.id}>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 pl-1">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <IconPin size={14} className="text-forest-700" />
                {s.name}
                <span className="code-tag text-[10.5px] font-normal text-ink-3">{s.assets.length}</span>
              </p>
              {canAdd && (
                <SoftButton onClick={() => onAsset(s)} size="sm">
                  <IconPlus size={13} strokeWidth={2.2} /> Add
                </SoftButton>
              )}
            </div>
            <div className="glass-inset rounded-2xl p-1">
              <AssetRows assets={s.assets} onEdit={canAdd ? (a) => onAsset(s, a) : undefined} />
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function AssetSheet({ open, site, asset, isAdmin, onClose }: { open: boolean; site: ClientSite; asset?: SiteAsset; isAdmin: boolean; onClose: () => void }) {
  const router = useRouter();
  const { nowMs } = useLive();
  const [form, setForm] = useState(() => ({
    name: asset?.name ?? "",
    kind: (asset?.kind ?? "network") as AssetKind,
    makeModel: asset?.makeModel ?? "",
    serial: asset?.serial ?? "",
    installedOn: asset?.installedOn ?? "",
    warrantyUntil: asset?.warrantyUntil ?? "",
    lastServiceOn: asset?.lastServiceOn ?? "",
    health: (asset?.health ?? "ok") as AssetHealth,
    notes: asset?.notes ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveAsset({ ...form, id: asset?.id, siteId: site.id });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  const remove = () =>
    start(async () => {
      const r = await archiveAsset({ id: asset?.id });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  return (
    <Sheet
      open={open}
      eyebrow={site.name}
      title={asset ? asset.name : "Add equipment"}
      onClose={onClose}
      footer={
        <div className="grid gap-2">
          <ErrorLine text={error} />
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={save} className="go h-11 flex-1 bg-forest-700 text-[13.5px] font-semibold text-paper hover:bg-forest-800 disabled:opacity-50">
              {pending ? "Saving…" : asset ? "Save" : "Add equipment"}
            </button>
            {asset && isAdmin && (
              <button type="button" disabled={pending} onClick={remove} className="alt h-11 border border-sand-300 px-4 text-[13px] font-medium text-breach hover:border-breach">
                Remove
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="grid gap-1.5">
        <span className="print-label text-ink-2">Health</span>
        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(HEALTH) as AssetHealth[]).map((h) => (
            <button key={h} type="button" aria-pressed={form.health === h} onClick={() => setForm((f) => ({ ...f, health: h }))} className={cn("choice h-10 border text-[12.5px] font-semibold transition", form.health === h ? "text-paper" : "border-sand-300 bg-paper text-ink hover:border-forest-700")} style={form.health === h ? { background: HEALTH[h].tone, borderColor: HEALTH[h].tone } : undefined}>
              {HEALTH[h].label}
            </button>
          ))}
        </div>
      </div>
      <Field label="Name" hint="Required">
        <input autoFocus value={form.name} onChange={set("name")} maxLength={120} placeholder="Core switch, Reception printer…" className={fieldCls} />
      </Field>
      <div className="grid gap-1.5">
        <span className="print-label text-ink-2">Kind</span>
        <div className="grid grid-cols-5 gap-1">
          {(Object.keys(ASSET_KIND) as AssetKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => setForm((f) => ({ ...f, kind: k }))} className={cn("choice h-9 border px-1 text-[11.5px] font-medium transition", form.kind === k ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-300 bg-paper text-ink-2 hover:border-forest-700")}>
              {ASSET_KIND[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Make and model">
          <input value={form.makeModel} onChange={set("makeModel")} maxLength={120} placeholder="Aruba 2930F 48G" className={fieldCls} />
        </Field>
        <Field label="Serial">
          <input value={form.serial} onChange={set("serial")} maxLength={80} placeholder="SG93KX01AB" className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Installed">
          <input type="date" value={form.installedOn} onChange={set("installedOn")} className={cn(fieldCls, "px-2 font-mono text-[12.5px]")} />
        </Field>
        <Field label="Warranty until">
          <input type="date" value={form.warrantyUntil} onChange={set("warrantyUntil")} className={cn(fieldCls, "px-2 font-mono text-[12.5px]")} />
        </Field>
        <Field label="Last serviced">
          <input type="date" value={form.lastServiceOn} onChange={set("lastServiceOn")} className={cn(fieldCls, "px-2 font-mono text-[12.5px]")} />
        </Field>
      </div>
      <button type="button" onClick={() => setForm((f) => ({ ...f, lastServiceOn: today }))} className="choice inline-flex h-9 items-center gap-2 justify-self-start border border-sand-300 bg-paper px-3 text-[12.5px] font-medium text-ink hover:border-forest-700">
        <IconSliders size={14} className="text-forest-700" />
        Serviced today
      </button>
      <Field label="Notes">
        <textarea rows={3} value={form.notes} onChange={set("notes")} maxLength={1000} placeholder="Ports 12–24 dropping power; replacement in stock." className={areaCls} />
      </Field>
    </Sheet>
  );
}

/* ── My follow-ups (Overview, Clients) ───────────────────── */

type FollowUp = { id: string; clientId: string; clientName: string; summary: string; at: string; kind: ActivityKind };
let followSeq = 0;

/** Follow-ups you own that aren't done, soonest first, live. */
export function useMyFollowUps(orgId: string | undefined, me: string) {
  const [state, setState] = useState<FollowUp[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!orgId || !me) return;
    let alive = true;
    createClient()
      .from("client_activities")
      .select("id, client_id, summary, follow_up_at, kind, clients(name)")
      .eq("org_id", orgId)
      .eq("follow_up_owner", me)
      .is("follow_up_done_at", null)
      .not("follow_up_at", "is", null)
      .order("follow_up_at")
      .limit(20)
      .then(({ data }) => {
        if (!alive) return;
        setState(
          ((data ?? []) as Record<string, unknown>[]).map((r) => ({
            id: r.id as string,
            clientId: r.client_id as string,
            clientName: ((r.clients as { name?: string } | null)?.name ?? "A client") as string,
            summary: r.summary as string,
            at: r.follow_up_at as string,
            kind: r.kind as ActivityKind,
          })),
        );
      });
    return () => {
      alive = false;
    };
  }, [orgId, me, version]);
  useEffect(() => {
    if (!orgId) return;
    const supabase = createClient();
    const ch = supabase
      .channel(`my-follow-ups:${orgId}:${++followSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_activities", filter: `org_id=eq.${orgId}` }, () => setVersion((v) => v + 1))
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [orgId]);
  return { list: state, reload: () => setVersion((v) => v + 1) };
}

export function MyFollowUps({ orgId }: { orgId: string }) {
  const { viewer, now, nowMs } = useLive();
  const { list, reload } = useMyFollowUps(orgId, viewer.id);
  const [pending, start] = useTransition();
  if (!list.length) return null;
  const due = list.filter((f) => new Date(f.at).getTime() < nowMs).length;
  return (
    <GlassCard
      id="follow-ups"
      title="Your follow-ups"
      subtitle={due ? `${due} overdue · ${list.length} in all` : `${list.length} coming up`}
      icon={
        <GlassIcon hue={HUE.ochre} size={36}>
          <IconPhone size={18} />
        </GlassIcon>
      }
      bodyClassName="px-3 pt-3 pb-4 sm:px-4"
    >
      <ul className="grid gap-0.5">
        {list.map((f, i) => {
          const late = new Date(f.at).getTime() < nowMs;
          return (
            <li key={f.id} className="rise group/row flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-paper/70" style={{ "--i": Math.min(i, 8) } as CSSProperties}>
              <button
                type="button"
                role="checkbox"
                aria-checked={false}
                aria-label={`Mark done: ${f.summary}`}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await setFollowUpDone({ id: f.id, done: true });
                    reload();
                  })
                }
                className="group/tick grid size-[22px] shrink-0 place-items-center rounded-[7px] bg-paper text-transparent shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.22)] transition-[background-color,box-shadow,color,transform] duration-300 hover:text-forest-700 hover:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)] active:scale-90 disabled:opacity-50"
              >
                <IconCheck size={13} strokeWidth={2.4} />
              </button>
              <Link href={`/clients?client=${f.clientId}`} className="min-w-0 flex-1 rounded-md outline-none focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
                <span className="block text-[13.5px] leading-snug font-semibold text-ink group-hover/row:text-forest-800">{f.summary}</span>
                <span className="block text-[11.5px] leading-snug text-ink-3">
                  {f.clientName} · {ACTIVITY_KIND[f.kind].label.toLowerCase()}
                </span>
              </Link>
              {late ? <ToneTag tone="#b3261e">overdue</ToneTag> : <span className="shrink-0 font-mono text-[11px] text-ink-3">{formatWhen(localTime(f.at), now)}</span>}
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}
