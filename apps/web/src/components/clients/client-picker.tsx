"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { monogramOf, primaryContact, type ClientRecord } from "@/lib/client-types";
import { IconPhone, IconPin, IconPlus, IconSearch, IconTeam } from "@/components/icons";

/*
 * Who the call is for: a client from the list (or a new one, made when an
 * admin logs the ticket; from anyone else the name just goes on the ticket),
 * then one of their sites and the person who called (or a new one). The
 * database keeps sites and contacts with their own client.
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

function Mark({ id, name, size = 32 }: { id: string; name: string; size?: number }) {
  const kit = kitFor(id);
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center font-display font-semibold" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: kit.bg, color: kit.fg }}>
      {monogramOf(name)}
    </span>
  );
}

const tile = (on: boolean) => cn("flex min-h-11 items-center gap-2 border px-3 py-2 text-left text-[13px] transition", on ? "border-forest-700 bg-forest-50 shadow-[inset_0_0_0_1px_var(--color-forest-700)]" : "border-sand-300 bg-paper hover:border-forest-700");

export function ClientPicker({ records, value, onChange, isAdmin }: { isAdmin: boolean; records: ClientRecord[]; value: Where; onChange: (w: Where) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const client = records.find((c) => c.id === value.clientId);
  const active = records.filter((c) => !c.archived);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = active.filter((c) => words.every((w) => [c.name, c.industry, ...c.contacts.map((k) => k.name), ...c.sites.map((s) => s.name)].join(" ").toLowerCase().includes(w))).slice(0, 8);
  const exact = active.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const set = (patch: Partial<Where>) => onChange({ ...value, ...patch });

  // Nothing chosen yet: search the list, or add the name as a new client.
  if (!client && !value.newClient) {
    return (
      <div className="relative">
        <label className="flex h-11 items-center gap-2 border border-sand-300 bg-paper px-3 focus-within:border-forest-700">
          <IconSearch size={16} className="shrink-0 text-ink-3" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
            maxLength={120}
            placeholder="Which client? Name, contact or site…"
            aria-label="Client"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none"
          />
        </label>
        {open && (hits.length > 0 || q.trim().length >= 2) && (
          <ul className="panel-in absolute inset-x-0 top-full z-20 max-h-72 overflow-y-auto border border-t-0 border-forest-700 bg-paper shadow-[0_18px_30px_-18px_rgb(10_33_28/0.5)]">
            {hits.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const k = primaryContact(c);
                    onChange({ ...NO_WHERE, clientId: c.id, siteId: c.sites.length === 1 ? c.sites[0]!.id : null, contactId: k?.id ?? null });
                    setQ("");
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-forest-50"
                >
                  <Mark id={c.id} name={c.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-ink">{c.name}</span>
                    <span className="block truncate text-[11.5px] text-ink-3">{[c.industry, primaryContact(c)?.name, `${c.sites.length} site${c.sites.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
            {q.trim().length >= 2 && !exact && (
              <li className="border-t border-sand-300/70">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange({ ...NO_WHERE, newClient: q.trim().slice(0, 120) });
                    setQ("");
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-forest-50"
                >
                  <span className="grid size-8 shrink-0 place-items-center border border-dashed border-forest-700 text-forest-700">
                    <IconPlus size={15} />
                  </span>
                  <span className="text-[13.5px] text-ink">
                    {isAdmin ? "Add" : "Use"} <span className="font-semibold">&ldquo;{q.trim()}&rdquo;</span>
                    {isAdmin ? " as a new client" : ", not on the client list"}
                  </span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    );
  }

  const name = client?.name ?? value.newClient;
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3 border border-forest-700 bg-paper p-2.5">
        <Mark id={client?.id ?? name} name={name} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-ink">{name}</p>
          <p className="truncate text-[11.5px] text-ink-3">{client ? [client.industry, client.phone].filter(Boolean).join(" · ") || "On the list" : isAdmin ? "New client: added when you log the ticket" : "Not on the list: only the name goes on the ticket"}</p>
        </div>
        <button type="button" onClick={() => onChange(NO_WHERE)} className="h-8 border border-sand-300 px-2.5 text-[12px] font-medium text-ink-2 hover:border-forest-700">
          Change
        </button>
      </div>

      <div className="grid gap-1.5">
        <span className="print-label flex items-center gap-1.5 text-ink-2">
          <IconPin size={13} /> Site
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {client?.sites.map((s) => (
            <button key={s.id} type="button" aria-pressed={value.siteId === s.id} onClick={() => set({ siteId: value.siteId === s.id ? null : s.id, newSite: "", assetId: null })} className={tile(value.siteId === s.id)}>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">{s.name}</span>
                {s.suburb && <span className="block truncate text-[11px] text-ink-3">{s.suburb}</span>}
              </span>
            </button>
          ))}
          <input value={value.newSite} onChange={(e) => set({ newSite: e.target.value, siteId: null, assetId: null })} maxLength={120} placeholder={client?.sites.length ? "Another site…" : "Site name (optional)"} aria-label="New site" className={cn("h-11 border bg-paper px-3 text-[13px] outline-none focus:border-forest-700", value.newSite ? "border-forest-700" : "border-dashed border-sand-400")} />
        </div>
        {client && value.siteId && client.sites.find((s) => s.id === value.siteId)?.access && <p className="text-[11.5px] text-ink-3">Getting in: {client.sites.find((s) => s.id === value.siteId)!.access}</p>}
      </div>

      {(() => {
        const assets = client?.sites.find((s) => s.id === value.siteId)?.assets ?? [];
        if (!assets.length) return null;
        return (
          <div className="panel-in grid gap-1.5">
            <span className="print-label text-ink-2">Which equipment? · optional</span>
            <div className="grid grid-cols-2 gap-1.5">
              {assets.map((a) => (
                <button key={a.id} type="button" aria-pressed={value.assetId === a.id} onClick={() => set({ assetId: value.assetId === a.id ? null : a.id })} className={tile(value.assetId === a.id)}>
                  <span className="size-2 shrink-0" style={{ background: a.health === "fault" ? "#b3261e" : a.health === "watch" ? "#b45309" : "#1f7a4d" }} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{a.name}</span>
                    <span className="block truncate font-mono text-[10.5px] text-ink-3">{a.serial ? "S/N " + a.serial : (a.makeModel ?? "")}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="grid gap-1.5">
        <span className="print-label flex items-center gap-1.5 text-ink-2">
          <IconTeam size={13} /> Who called
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {client?.contacts.map((k) => (
            <button key={k.id} type="button" aria-pressed={value.contactId === k.id} onClick={() => set({ contactId: value.contactId === k.id ? null : k.id, newContact: "", newContactPhone: "" })} className={tile(value.contactId === k.id)}>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">
                  {k.name}
                  {k.isPrimary && <span className="ml-1.5 font-mono text-[9px] text-forest-700">PRIMARY</span>}
                </span>
                <span className="block truncate text-[11px] text-ink-3">{[k.role, k.phone].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_150px] gap-1.5">
          <input value={value.newContact} onChange={(e) => set({ newContact: e.target.value, contactId: null })} maxLength={120} placeholder={client?.contacts.length ? "Someone else…" : "Their name (optional)"} aria-label="New contact name" className={cn("h-11 border bg-paper px-3 text-[13px] outline-none focus:border-forest-700", value.newContact ? "border-forest-700" : "border-dashed border-sand-400")} />
          <label className={cn("flex h-11 items-center gap-1.5 border bg-paper px-2.5 focus-within:border-forest-700", value.newContact ? "border-sand-300" : "border-dashed border-sand-400")}>
            <IconPhone size={14} className="shrink-0 text-ink-3" />
            <input value={value.newContactPhone} onChange={(e) => set({ newContactPhone: e.target.value })} maxLength={40} inputMode="tel" placeholder="Phone" aria-label="New contact phone" disabled={!value.newContact} className="h-full min-w-0 flex-1 bg-transparent font-mono text-[12.5px] outline-none disabled:opacity-50" />
          </label>
        </div>
      </div>
    </div>
  );
}
