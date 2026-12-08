"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/motion";
import { hasMapbox, nameOf, newSession, retrieve, suggest, type Suggestion } from "@/lib/mapbox";
import { CLIENT_STATUS, type ClientContact, type ClientRecord, type ClientSite, type ClientStatus } from "@/lib/client-types";
import type { Person } from "@/lib/mock-data";
import { archiveClient, archiveContact, archiveSite, saveClient, saveContact, saveSite } from "@/app/actions/clients";
import { IconClose, IconPin, IconSearch } from "@/components/icons";
import { SiteMap } from "@/components/places/site-map";
import { FilterSelect } from "@/components/ui/filter-select";
import { useGlassLook } from "@/components/shell/look-scope";

/*
 * The forms behind the Clients page: a client, a contact, a site. Each
 * opens in a sheet that slides in from the right (Esc or the backdrop
 * closes it). Anyone adds; admins edit and archive (the server and the
 * database check that again). On glass pages (useGlassLook) the sheet floats
 * as a frosted panel and the fields round off (`.field`, `.choice`, `.go`,
 * `.alt`, `.boxed`, `.note-bad` in globals.css); elsewhere it stays sharp.
 */

export const fieldCls = "field h-10 w-full border border-sand-300 bg-paper px-3 text-[13.5px] text-ink outline-none transition placeholder:text-ink-3 focus:border-forest-700";
export const areaCls = "field w-full resize-y border border-sand-300 bg-paper px-3 py-2.5 text-[13.5px] leading-relaxed text-ink outline-none transition placeholder:text-ink-3 focus:border-forest-700";

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("grid gap-1.5", className)}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="print-label text-ink-2">{label}</span>
        {hint && <span className="text-[11px] text-ink-3">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/** A sheet from the right: a modal <dialog>, so focus stays inside and Esc closes it. */
export function Sheet({ open, title, eyebrow, onClose, children, footer }: { open: boolean; title: string; eyebrow?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const glass = useGlassLook();
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  const close = () => (prefersReducedMotion() ? finish() : setClosing(true));
  const finish = () => {
    setClosing(false);
    ref.current?.close();
    onClose();
  };
  if (glass)
    return (
      <dialog
        ref={ref}
        aria-label={title}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => e.target === ref.current && close()}
        className="sheet-glass fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[544px] overflow-visible bg-transparent p-0"
      >
        {open && (
          <div
            className={cn("sheet-panel absolute inset-3 flex flex-col overflow-hidden rounded-[28px] sm:inset-4", closing ? "drawer-out" : "drawer-right")}
            onAnimationEnd={(e) => closing && e.target === e.currentTarget && finish()}
          >
            <div className="flex shrink-0 items-start gap-3 px-6 pt-6 pb-4">
              <div className="min-w-0 flex-1">
                {eyebrow && <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">{eyebrow}</p>}
                <h2 className="mt-1 font-display text-[26px] leading-[1.1] font-[440] tracking-[-0.01em] text-ink">{title}</h2>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="glass-inset lift grid size-10 shrink-0 place-items-center rounded-xl text-ink-2 outline-none hover:text-ink focus-visible:shadow-[0_0_0_2px_var(--color-forest-700)]">
                <IconClose size={18} className="transition-transform duration-300 hover:rotate-90" />
              </button>
            </div>
            <div aria-hidden="true" className="mx-6 h-px shrink-0 bg-[linear-gradient(90deg,transparent,rgb(16_36_31/0.12),transparent)]" />
            <div className="stage-scroll panel-in flex-1 space-y-4 px-6 py-5">{children}</div>
            {footer && (
              <>
                <div aria-hidden="true" className="mx-6 h-px shrink-0 bg-[linear-gradient(90deg,transparent,rgb(16_36_31/0.12),transparent)]" />
                <div className="shrink-0 px-6 pt-4 pb-6">{footer}</div>
              </>
            )}
          </div>
        )}
      </dialog>
    );
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === ref.current && close()}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[520px] bg-transparent p-0 backdrop:animate-[fade-in_0.3s_ease] backdrop:bg-forest-950/40 backdrop:backdrop-blur-[2px]"
    >
      {open && (
        <div className={cn("flex h-full flex-col bg-sand-100 shadow-[-24px_0_48px_-12px_rgb(10_33_28/0.35)]", closing ? "drawer-out" : "drawer-right")} onAnimationEnd={(e) => closing && e.target === e.currentTarget && finish()}>
          <div className="flex shrink-0 items-start gap-3 border-b border-sand-300 bg-paper px-5 py-4">
            <div className="min-w-0 flex-1">
              {eyebrow && <p className="print-label text-ink-3">{eyebrow}</p>}
              <h2 className="mt-0.5 font-display text-[24px] leading-tight font-[440] text-ink">{title}</h2>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
              <IconClose size={18} />
            </button>
          </div>
          <div className="panel-in flex-1 space-y-4 overflow-y-auto px-5 py-5">{children}</div>
          {footer && <div className="shrink-0 border-t border-sand-300 bg-paper p-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

function Footer({ pending, label, onSave, onArchive, archiveLabel, error }: { pending: boolean; label: string; onSave: () => void; onArchive?: () => void; archiveLabel?: string; error: string | null }) {
  return (
    <div className="grid gap-2">
      {error && <p className="note-bad panel-in border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={onSave} className="go h-11 flex-1 bg-forest-700 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50">
          {pending ? "Saving…" : label}
        </button>
        {onArchive && (
          <button type="button" disabled={pending} onClick={onArchive} className="alt h-11 border border-sand-300 px-4 text-[13px] font-medium text-breach transition hover:border-breach disabled:opacity-50">
            {archiveLabel ?? "Archive"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ── A client ────────────────────────────────────────────── */

export function ClientSheet({ open, client, people, isAdmin, onClose, onSaved }: { open: boolean; client?: ClientRecord; people: Person[]; isAdmin: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const router = useRouter();
  const glass = useGlassLook();
  const [form, setForm] = useState(() => ({
    name: client?.name ?? "",
    industry: client?.industry ?? "",
    status: (client?.status ?? "active") as ClientStatus,
    manager: client?.manager ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    address: client?.address ?? "",
    since: client?.since?.slice(0, 4) ?? "",
    tags: client?.tags.join(", ") ?? "",
    notes: client?.notes ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveClient({ ...form, id: client?.id, tags: form.tags.split(",") });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onSaved(r.id);
    });
  const archive = () =>
    start(async () => {
      const r = await archiveClient({ id: client?.id, archived: !client?.archived });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });

  return (
    <Sheet
      open={open}
      eyebrow={client ? "Edit client" : "New client"}
      title={client ? client.name : "Add a client"}
      onClose={onClose}
      footer={<Footer pending={pending} error={error} label={client ? "Save changes" : "Add client"} onSave={save} onArchive={client && isAdmin ? archive : undefined} archiveLabel={client?.archived ? "Bring back" : "Archive"} />}
    >
      <Field label="Name" hint="Required">
        <input autoFocus value={form.name} onChange={set("name")} maxLength={120} placeholder="Marula Hotel" className={fieldCls} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Industry">
          <input value={form.industry} onChange={set("industry")} maxLength={60} list="industries" placeholder="Hospitality" className={fieldCls} />
          <datalist id="industries">
            {["Healthcare", "Hospitality", "Logistics", "Education", "Professional services", "Retail", "Manufacturing", "Government", "Finance"].map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label="Client since" hint="Year">
          <input value={form.since} onChange={set("since")} inputMode="numeric" maxLength={4} placeholder="2021" className={cn(fieldCls, "font-mono")} />
        </Field>
      </div>
      <div className="grid gap-1.5">
        <span className="print-label text-ink-2">Status</span>
        <div role="radiogroup" className="grid grid-cols-4 gap-1.5">
          {(Object.keys(CLIENT_STATUS) as ClientStatus[]).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={form.status === s} onClick={() => setForm((f) => ({ ...f, status: s }))} className={cn("choice h-10 border text-[12.5px] font-semibold transition", form.status === s ? "text-paper" : "border-sand-300 bg-paper text-ink hover:border-forest-700")} style={form.status === s ? { background: CLIENT_STATUS[s].tone, borderColor: CLIENT_STATUS[s].tone } : undefined}>
              {CLIENT_STATUS[s].label}
            </button>
          ))}
        </div>
      </div>
      {glass ? (
        <div className="grid gap-1.5">
          <span className="print-label text-ink-2">Account manager</span>
          <FilterSelect
            block
            label="Account manager"
            value={form.manager}
            fallback=""
            onChange={(v) => setForm((f) => ({ ...f, manager: v }))}
            options={[{ value: "", label: "Nobody yet" }, ...people.map((p) => ({ value: p.id, label: p.role ? `${p.name} · ${p.role}` : p.name }))]}
          />
        </div>
      ) : (
        <Field label="Account manager">
          <select value={form.manager} onChange={set("manager")} className={fieldCls}>
            <option value="">Nobody yet</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.role ? ` · ${p.role}` : ""}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone">
          <input value={form.phone} onChange={set("phone")} maxLength={40} inputMode="tel" placeholder="011 555 0178" className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
        <Field label="Email">
          <input value={form.email} onChange={set("email")} maxLength={160} type="email" placeholder="office@marula.co.za" className={fieldCls} />
        </Field>
      </div>
      <Field label="Address">
        <input value={form.address} onChange={set("address")} maxLength={240} placeholder="88 Rivonia Road, Sandton" className={fieldCls} />
      </Field>
      <Field label="Tags" hint="Comma separated">
        <input value={form.tags} onChange={set("tags")} placeholder="Gold, 24/7, Fibre" className={fieldCls} />
      </Field>
      <Field label="Notes">
        <textarea rows={4} value={form.notes} onChange={set("notes")} maxLength={4000} placeholder="Anything the team should know about them." className={areaCls} />
      </Field>
    </Sheet>
  );
}

/* ── A contact ───────────────────────────────────────────── */

export function ContactSheet({ open, clientId, clientName, contact, isAdmin, onClose }: { open: boolean; clientId: string; clientName: string; contact?: ClientContact; isAdmin: boolean; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(() => ({ name: contact?.name ?? "", role: contact?.role ?? "", phone: contact?.phone ?? "", email: contact?.email ?? "", notes: contact?.notes ?? "", isPrimary: contact?.isPrimary ?? false }));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: "name" | "role" | "phone" | "email" | "notes") => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveContact({ ...form, id: contact?.id, clientId });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  const archive = () =>
    start(async () => {
      const r = await archiveContact({ id: contact?.id });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  return (
    <Sheet open={open} eyebrow={clientName} title={contact ? `Edit ${contact.name}` : "Add a contact"} onClose={onClose} footer={<Footer pending={pending} error={error} label={contact ? "Save contact" : "Add contact"} onSave={save} onArchive={contact && isAdmin ? archive : undefined} archiveLabel="Remove" />}>
      <Field label="Name" hint="Required">
        <input autoFocus value={form.name} onChange={set("name")} maxLength={120} placeholder="Thuli Dlamini" className={fieldCls} />
      </Field>
      <Field label="Role">
        <input value={form.role} onChange={set("role")} maxLength={80} placeholder="Front office manager" className={fieldCls} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone">
          <input value={form.phone} onChange={set("phone")} maxLength={40} inputMode="tel" placeholder="082 555 0178" className={cn(fieldCls, "font-mono text-[13px]")} />
        </Field>
        <Field label="Email">
          <input value={form.email} onChange={set("email")} maxLength={160} type="email" placeholder="thuli@marula.co.za" className={fieldCls} />
        </Field>
      </div>
      <button type="button" role="checkbox" aria-checked={form.isPrimary} onClick={() => setForm((f) => ({ ...f, isPrimary: !f.isPrimary }))} className="choice flex w-full items-center gap-3 border border-sand-300 bg-paper p-3 text-left transition hover:border-forest-700">
        <span className={cn("tick grid size-[18px] shrink-0 place-items-center border", form.isPrimary ? "border-forest-700 bg-forest-700" : "border-sand-400")}>{form.isPrimary && <span className="tick size-2 bg-paper" />}</span>
        <span>
          <span className="block text-[13.5px] font-semibold text-ink">Primary contact</span>
          <span className="block text-[12px] text-ink-3">The first person we call. Takes over from the current one.</span>
        </span>
      </button>
      <Field label="Notes">
        <textarea rows={3} value={form.notes} onChange={set("notes")} maxLength={1000} placeholder="Best reached after 10:00; prefers WhatsApp." className={areaCls} />
      </Field>
    </Sheet>
  );
}

/* ── A site ──────────────────────────────────────────────── */

/** Search an address (Mapbox), pick one, and the pin drops on the map. */
export function SiteSheet({ open, clientId, clientName, site, isAdmin, onClose }: { open: boolean; clientId: string; clientName: string; site?: ClientSite; isAdmin: boolean; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(() => ({ name: site?.name ?? "", address: site?.address ?? "", suburb: site?.suburb ?? "", hours: site?.hours ?? "", access: site?.access ?? "" }));
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(site?.lat != null && site?.lng != null ? { lat: site.lat, lng: site.lng } : null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Suggestion[]>([]);
  const session = useRef(newSession());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (q.trim().length < 3) return;
    const t = window.setTimeout(() => void suggest(q, session.current).then(setHits), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const choose = async (h: Suggestion) => {
    setHits([]);
    setQ("");
    const place = await retrieve(h.id, session.current);
    session.current = newSession();
    if (!place) return setError("Couldn't find that address on the map. Try another, or type it in.");
    const parts = (place.name ?? h.detail).split(",").map((x) => x.trim());
    setPin({ lat: place.lat, lng: place.lng });
    setForm((f) => ({ ...f, address: parts[0] ?? h.name, suburb: parts[1] ?? f.suburb, name: f.name || h.name }));
  };

  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveSite({ ...form, id: site?.id, clientId, lat: pin?.lat, lng: pin?.lng });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });
  const archive = () =>
    start(async () => {
      const r = await archiveSite({ id: site?.id });
      if (!r.ok) return setError(r.error);
      router.refresh();
      onClose();
    });

  return (
    <Sheet open={open} eyebrow={clientName} title={site ? `Edit ${site.name}` : "Add a site"} onClose={onClose} footer={<Footer pending={pending} error={error} label={site ? "Save site" : "Add site"} onSave={save} onArchive={site && isAdmin ? archive : undefined} archiveLabel="Remove" />}>
      {hasMapbox && (
        <div className="relative">
          <label className="field flex h-11 items-center border border-sand-300 bg-paper focus-within:border-forest-700">
            <span className="grid w-10 place-items-center text-ink-3">
              <IconSearch size={17} />
            </span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find the address on the map…" className="h-full flex-1 bg-transparent pr-3 text-[13.5px] outline-none placeholder:text-ink-3" />
          </label>
          {hits.length > 0 && q.trim().length >= 3 && (
            <ul className="boxed menu panel-in absolute inset-x-0 top-full z-10 max-h-64 overflow-y-auto border border-t-0 border-forest-700 bg-paper shadow-[0_18px_30px_-18px_rgb(10_33_28/0.5)]">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => void choose(h)} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-forest-50">
                    <IconPin size={16} className="mt-0.5 shrink-0 text-forest-700" />
                    <span className="min-w-0">
                      <span className="block text-[13.5px] leading-snug font-semibold text-ink">{h.name}</span>
                      <span className="block text-[11.5px] leading-snug text-ink-3">{h.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="boxed overflow-hidden border border-sand-300 bg-paper">
        <SiteMap
          points={pin ? [{ id: "pin", lat: pin.lat, lng: pin.lng, title: form.name || "This site", subtitle: form.suburb, health: "ok", open: 0 }] : []}
          selectedId={pin ? "pin" : null}
          onSelect={() => undefined}
          onPick={(at) => {
            setPin(at);
            if (hasMapbox && !form.address)
              void nameOf({ ...at, name: null }).then((n) => {
                if (!n) return;
                const parts = n.split(",").map((x) => x.trim());
                setForm((f) => (f.address ? f : { ...f, address: parts[0] ?? n, suburb: f.suburb || (parts[1] ?? "") }));
              });
          }}
          className="h-[240px]"
          label="Where the site is: click to place the pin"
        />
        <div className="flex items-center justify-between border-t border-sand-300/70 px-3 py-2 font-mono text-[10.5px] text-ink-3">
          <span>{pin ? `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}` : "Click the map to drop the pin, or search above"}</span>
          {pin && (
            <button type="button" onClick={() => setPin(null)} className="text-forest-700 hover:underline">
              Clear pin
            </button>
          )}
        </div>
      </div>
      <Field label="Site name" hint="Required">
        <input value={form.name} onChange={set("name")} maxLength={120} placeholder="Head office, Warehouse B…" className={fieldCls} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <Field label="Street address">
          <input value={form.address} onChange={set("address")} maxLength={240} placeholder="88 Rivonia Road" className={fieldCls} />
        </Field>
        <Field label="Suburb">
          <input value={form.suburb} onChange={set("suburb")} maxLength={80} placeholder="Sandton" className={fieldCls} />
        </Field>
      </div>
      <Field label="Hours">
        <input value={form.hours} onChange={set("hours")} maxLength={120} placeholder="Mon–Fri 08:00–17:00" className={fieldCls} />
      </Field>
      <Field label="Getting in" hint="Gate codes, who to ask, parking">
        <textarea rows={3} value={form.access} onChange={set("access")} maxLength={1000} placeholder="Sign in at security; the comms cupboard key is at reception." className={areaCls} />
      </Field>
    </Sheet>
  );
}
