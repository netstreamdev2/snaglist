"use client";

import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { HEALTH, monogramOf, primaryContact, type ClientRecord } from "@/lib/client-types";
import { IconCheck, IconPhone, IconPin, IconPlus, IconSearch, IconTeam } from "@/components/icons";
import { AI_HUE, ByMark, Panel, StepHead } from "./bits";
import { burstFrom } from "./fx";

/*
 * Step 3: who it's for. The client (from the list, or a new one: made when
 * an admin logs the ticket; from anyone else the name just goes on the
 * ticket), then their site, the equipment at fault and who called. When the
 * notes name the client, Snag AI has already locked on to it: corner
 * brackets close in around the card. Hovering any card shows the brackets
 * too. The database keeps sites and contacts with their own client. One
 * screen: long lists scroll inside their own panel.
 */

export type Where = {
  clientId: string | null;
  /** A client that isn't on the list yet. */
  newClient: string;
  siteId: string | null;
  newSite: string;
  contactId: string | null;
  newContact: string;
  newContactPhone: string;
  /** The equipment at fault, at the chosen site. */
  assetId: string | null;
};

export const NO_WHERE: Where = { clientId: null, newClient: "", siteId: null, newSite: "", contactId: null, newContact: "", newContactPhone: "", assetId: null };

/** The client's name for summaries ("Marula Hotel · Front desk"). */
export function whereLabel(w: Where, records: ClientRecord[]) {
  const c = records.find((x) => x.id === w.clientId);
  const site = c?.sites.find((s) => s.id === w.siteId)?.name ?? w.newSite.trim();
  return [c?.name ?? w.newClient.trim(), site].filter(Boolean).join(" · ");
}

function Mark({ id, name, size = 40 }: { id: string; name: string; size?: number }) {
  const kit = kitFor(id);
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-[30%] font-display font-semibold" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: kit.bg, color: kit.fg, boxShadow: `0 10px 22px -12px ${kit.bg}` }}>
      {monogramOf(name)}
    </span>
  );
}

const Brackets = () => (
  <>
    <i />
    <i />
    <i />
    <i />
  </>
);

export function WhereStep({
  hue,
  isAdmin,
  clients,
  recent,
  value,
  onChange,
  spotted,
}: {
  hue: string;
  isAdmin: boolean;
  clients: ClientRecord[];
  /** Clients with the latest tickets first, for before anything's typed. */
  recent: string[];
  value: Where;
  onChange: (w: Where, el?: HTMLElement) => void;
  /** Spotted in the notes, and from what. */
  spotted: { why: string; onNotThem: () => void } | null;
}) {
  const [q, setQ] = useState("");
  const client = clients.find((c) => c.id === value.clientId);
  const active = clients.filter((c) => !c.archived);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? active.filter((c) => words.every((w) => [c.name, c.industry, ...c.contacts.map((k) => k.name), ...c.sites.map((s) => s.name)].join(" ").toLowerCase().includes(w))).slice(0, 9)
    : [...recent.map((id) => active.find((c) => c.id === id)).filter((c): c is ClientRecord => Boolean(c)), ...active.filter((c) => !recent.includes(c.id))].slice(0, 6);
  const exact = active.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const set = (patch: Partial<Where>, el?: HTMLElement) => onChange({ ...value, ...patch }, el);
  const site = client?.sites.find((s) => s.id === value.siteId);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <StepHead n={3} of={6} title="Who's it for?" hint="The client, their site and who called. Not for a client? Just carry on." aside={spotted ? <ByMark dark by="spotted" why={`Spotted from ${spotted.why}`} onUndo={spotted.onNotThem} /> : undefined} />

      {!client && !value.newClient ? (
        <Panel className="@container/found flex min-h-0 flex-1 flex-col">
          <label className="glass-inset flex h-13 shrink-0 items-center gap-3 rounded-2xl px-4 transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-forest-700)]">
            <IconSearch size={20} className="shrink-0 text-ink-3" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} maxLength={120} placeholder="Which client? A name, a contact or a site…" aria-label="Find the client" className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-3/60" />
          </label>
          <p className="mt-3.5 shrink-0 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">{words.length ? `${hits.length} found` : "Lately"}</p>
          <div className="stage-scroll -mx-1 mt-2 grid min-h-0 flex-1 content-start gap-3 px-1 pt-2 pb-1 @[34rem]/found:grid-cols-2 @[54rem]/found:grid-cols-3">
            {hits.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={(e) => {
                  burstFrom(e.currentTarget, kitFor(c.id).bg, 12);
                  const k = primaryContact(c);
                  onChange({ ...NO_WHERE, clientId: c.id, siteId: c.sites.length === 1 ? c.sites[0]!.id : null, contactId: k?.id ?? null }, e.currentTarget);
                }}
                className="lock glass-inset group relative flex items-center gap-3 rounded-2xl p-3.5 text-left transition-[translate,box-shadow] duration-300 hover:-translate-y-1 [animation:rise_.4s_var(--ease-soft)_both]"
                style={{ "--lock": kitFor(c.id).bg, animationDelay: `${i * 40}ms` } as CSSProperties}
              >
                <Brackets />
                <Mark id={c.id} name={c.name} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] leading-snug font-semibold text-ink">{c.name}</span>
                  <span className="line-clamp-2 text-[12px] text-ink-3">{[c.industry, primaryContact(c)?.name, `${c.sites.length} site${c.sites.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            ))}
            {q.trim().length >= 2 && !exact && (
              <button
                type="button"
                onClick={(e) => onChange({ ...NO_WHERE, newClient: q.trim().slice(0, 120) }, e.currentTarget)}
                className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-forest-700/40 p-3.5 text-left transition-colors hover:border-forest-700 hover:bg-forest-50/60"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-[30%] border-2 border-dashed border-forest-700 text-forest-700">
                  <IconPlus size={18} />
                </span>
                <span className="text-[13.5px] text-ink">
                  {isAdmin ? "Add" : "Use"} <b>&ldquo;{q.trim()}&rdquo;</b>
                  {isAdmin ? " as a new client" : ", not on the list"}
                </span>
              </button>
            )}
          </div>
          {!hits.length && !q.trim() && <p className="mt-3 text-[13px] text-ink-3">No clients on the list yet. Type a name to use one.</p>}
        </Panel>
      ) : (
        <>
          <div className="lock relative shrink-0" data-locked="" style={{ "--lock": spotted ? AI_HUE : client ? kitFor(client.id).bg : hue } as CSSProperties}>
            <Brackets />
            <Panel className="flex flex-wrap items-center gap-4 py-3.5 [animation:pop-in_.5s_var(--ease-soft)_both] sm:py-3.5">
              <Mark id={client?.id ?? value.newClient} name={client?.name ?? value.newClient} size={50} />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[clamp(20px,3vh,26px)] leading-tight text-ink">{client?.name ?? value.newClient}</p>
                <p className="line-clamp-1 text-[13px] text-ink-3">{client ? [client.industry, client.phone].filter(Boolean).join(" · ") || "On the list" : isAdmin ? "New client: added when you log the ticket" : "Not on the list: only the name goes on the ticket"}</p>
              </div>
              <button type="button" onClick={() => onChange(NO_WHERE)} className="h-10 rounded-xl bg-[rgb(16_36_31/0.06)] px-4 text-[13px] font-semibold text-ink-2 hover:bg-[rgb(16_36_31/0.1)] hover:text-ink">
                Change
              </button>
            </Panel>
          </div>

          <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
            <Panel className="stage-scroll @container/sites grid min-h-0 content-start gap-3">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
                <IconPin size={14} /> Site
              </p>
              <div className="grid gap-2 @[30rem]/sites:grid-cols-2">
                {client?.sites.map((s) => (
                  <Tile key={s.id} on={value.siteId === s.id} hue={hue} onPick={(el) => set({ siteId: value.siteId === s.id ? null : s.id, newSite: "", assetId: null }, el)} title={s.name} sub={s.suburb} />
                ))}
              </div>
              <input value={value.newSite} onChange={(e) => set({ newSite: e.target.value, siteId: null, assetId: null })} maxLength={120} placeholder={client?.sites.length ? "Another site…" : "Site name (optional)"} aria-label="New site" className={field(Boolean(value.newSite))} />
              {site?.access && <p className="text-[12.5px] text-ink-3">Getting in: {site.access}</p>}
              {site && site.assets.length > 0 && (
                <div className="mt-1 grid gap-2 [animation:rise_.35s_var(--ease-soft)_both]">
                  <p className="text-[12px] font-semibold tracking-wide text-ink-3 uppercase">Which equipment? · optional</p>
                  <div className="grid gap-2 @[30rem]/sites:grid-cols-2">
                    {site.assets.map((a) => (
                      <Tile
                        key={a.id}
                        on={value.assetId === a.id}
                        hue={hue}
                        onPick={(el) => set({ assetId: value.assetId === a.id ? null : a.id }, el)}
                        title={a.name}
                        sub={a.serial ? `S/N ${a.serial}` : (a.makeModel ?? undefined)}
                        dot={HEALTH[a.health].tone}
                      />
                    ))}
                  </div>
                </div>
              )}
            </Panel>

            <Panel className="stage-scroll @container/callers grid min-h-0 content-start gap-3">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
                <IconTeam size={14} /> Who called
              </p>
              <div className="grid gap-2 @[30rem]/callers:grid-cols-2">
                {client?.contacts.map((k) => (
                  <Tile key={k.id} on={value.contactId === k.id} hue={hue} onPick={(el) => set({ contactId: value.contactId === k.id ? null : k.id, newContact: "", newContactPhone: "" }, el)} title={k.name} sub={[k.isPrimary ? "Primary" : null, k.role, k.phone].filter(Boolean).join(" · ")} />
                ))}
              </div>
              <div className="grid grid-cols-[1fr_150px] gap-2">
                <input value={value.newContact} onChange={(e) => set({ newContact: e.target.value, contactId: null })} maxLength={120} placeholder={client?.contacts.length ? "Someone else…" : "Their name (optional)"} aria-label="New contact name" className={field(Boolean(value.newContact))} />
                <label className={cn("flex h-11 items-center gap-1.5 rounded-xl px-2.5 transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-forest-700)]", value.newContact ? "bg-paper/85 shadow-[0_0_0_1px_rgb(16_36_31/0.12)]" : "border border-dashed border-sand-400 bg-paper/50")}>
                  <IconPhone size={14} className="shrink-0 text-ink-3" />
                  <input value={value.newContactPhone} onChange={(e) => set({ newContactPhone: e.target.value })} maxLength={40} inputMode="tel" placeholder="Phone" aria-label="New contact phone" disabled={!value.newContact} className="h-full min-w-0 flex-1 bg-transparent font-mono text-[12.5px] outline-none disabled:opacity-50" />
                </label>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

const field = (filled: boolean) => cn("h-11 rounded-xl px-3 text-[13.5px] outline-none transition-shadow focus:shadow-[0_0_0_2px_var(--color-forest-700)]", filled ? "bg-paper/85 shadow-[0_0_0_1px_rgb(16_36_31/0.12)]" : "border border-dashed border-sand-400 bg-paper/50");

function Tile({ on, hue, onPick, title, sub, dot }: { on: boolean; hue: string; onPick: (el: HTMLButtonElement) => void; title: string; sub?: string | null; dot?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={(e) => {
        if (!on) burstFrom(e.currentTarget, hue, 8);
        onPick(e.currentTarget);
      }}
      className={cn("relative flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition-[translate,box-shadow,background-color] duration-300 hover:-translate-y-0.5", on ? "bg-paper/95" : "glass-inset")}
      style={on ? { boxShadow: `inset 0 0 0 2px ${hue}, 0 10px 22px -14px ${hue}` } : undefined}
    >
      {dot && <span className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-semibold text-ink">{title}</span>
        {sub && <span className="line-clamp-2 text-[11.5px] text-ink-3">{sub}</span>}
      </span>
      {on && <IconCheck size={15} strokeWidth={2.4} className="shrink-0 [animation:pop-in_.35s_var(--ease-soft)_both]" style={{ color: hue }} />}
    </button>
  );
}
