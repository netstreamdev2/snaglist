"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { usePeople } from "@/components/live/live-data";
import { IconCheck, IconLock, IconPeople, IconSearch } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { burstFrom } from "@/components/tickets/intake/fx";
import { setTicketPrivacy } from "@/app/actions/tickets";
import type { Ticket } from "@/lib/mock-data";

/*
 * Who can see a ticket (2026-12-08): everyone in the workspace, or private.
 * A private ticket opens only for whoever logged it, the people on it and
 * the people picked here: not even other admins (the database enforces it,
 * migration 20261208090000_private_tickets.sql). Used on the ticket stage
 * and in the ticket view. Glass, rounded; names wrap.
 */

const LOCK = "#5b3a73";

export function PrivatePicker({
  me,
  loggedBy,
  team,
  isPrivate,
  viewers,
  onChange,
  disabled = false,
  admins = [],
}: {
  me: string;
  /** Whoever logged it (they always see it). Defaults to `me` while logging. */
  loggedBy?: string;
  team: string[];
  isPrivate: boolean;
  viewers: string[];
  onChange: (isPrivate: boolean, viewers: string[]) => void;
  disabled?: boolean;
  /** Admin ids: a private ticket nobody can assign gets a warning. */
  admins?: string[];
}) {
  const people = usePeople();
  const [q, setQ] = useState("");
  const owner = loggedBy ?? me;
  const everyone = useMemo(() => Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id)).sort((a, b) => a.name.localeCompare(b.name)), [people]);
  const rows = everyone.filter((p) => p.id !== owner && (!q || `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase())));
  const sees = (id: string) => id === owner || team.includes(id) || viewers.includes(id);
  const count = new Set([owner, ...team, ...viewers]).size;
  const noAssigner = isPrivate && team.length === 0 && admins.length > 0 && !admins.some((a) => sees(a));

  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label="Who can see it" className="grid grid-cols-2 gap-2">
        {[
          { on: !isPrivate, label: "Everyone", hint: "The whole workspace", icon: <IconPeople size={16} />, pick: () => onChange(false, []) },
          { on: isPrivate, label: "Private", hint: "Only people you pick", icon: <IconLock size={16} />, pick: () => onChange(true, viewers) },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={o.on}
            disabled={disabled}
            onClick={(e) => {
              if (o.on) return;
              if (o.label === "Private") burstFrom(e.currentTarget, LOCK, 8);
              o.pick();
            }}
            className={cn("flex items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-[box-shadow,background-color,translate] duration-300 hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-60", o.on ? "bg-paper/95" : "glass-inset")}
            style={o.on ? { boxShadow: `inset 0 0 0 2px ${o.label === "Private" ? LOCK : "var(--color-forest-700)"}, 0 10px 22px -14px ${o.label === "Private" ? LOCK : "#1a4f43"}` } : undefined}
          >
            <span className="mt-0.5 shrink-0" style={{ color: o.label === "Private" ? LOCK : "var(--color-forest-700)" }}>
              {o.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[13.5px] leading-tight font-semibold text-ink">{o.label}</span>
              <span className="block text-[11.5px] leading-snug text-ink-3">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>

      {isPrivate && (
        <div className="grid gap-2 [animation:rise_.35s_var(--ease-soft)_both]">
          <p className="rounded-xl px-3 py-2 text-[12.5px] leading-snug" style={{ background: `color-mix(in oklab, ${LOCK} 8%, rgb(255 253 249 / 0.9))`, color: LOCK, boxShadow: `inset 3px 0 0 ${LOCK}` }}>
            {count === 1 ? "Only you" : `${count} people`} can open it: whoever logged it, the people on it and those ticked here. Not even other admins.
          </p>
          {noAssigner && <p className="rounded-xl bg-[rgb(251_244_225/0.9)] px-3 py-2 text-[12.5px] leading-snug text-[#5c4510] shadow-[inset_3px_0_0_#b45309]">Nobody is on it yet. Tick an admin, or no one can assign it.</p>}
          <label className="glass-inset flex h-10 items-center gap-2 rounded-xl px-3 focus-within:shadow-[0_0_0_2px_var(--color-forest-700)]">
            <IconSearch size={15} className="shrink-0 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} disabled={disabled} placeholder="Find someone" aria-label="Find someone to share it with" className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none" />
          </label>
          <ul className="stage-scroll grid max-h-[220px] content-start gap-1.5 overflow-y-auto p-0.5">
            {rows.map((p) => {
              const onTeam = team.includes(p.id);
              const on = onTeam || viewers.includes(p.id);
              const kit = kitFor(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={disabled || onTeam}
                    onClick={() => onChange(true, viewers.includes(p.id) ? viewers.filter((v) => v !== p.id) : [...viewers, p.id])}
                    className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-[background-color,box-shadow] duration-200", on ? "bg-paper/95" : "hover:bg-paper/70")}
                    style={on ? ({ boxShadow: `inset 0 0 0 1.5px ${kit.bg}` } as CSSProperties) : undefined}
                  >
                    <Avatar id={p.id} size={26} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-snug font-semibold text-ink">{p.name}</span>
                      <span className="block text-[11.5px] leading-snug text-ink-3">{onTeam ? "On it" : p.role || "No title"}</span>
                    </span>
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-md", on ? "text-paper" : "shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.2)]")} style={on ? { background: onTeam ? "#5e6a64" : kit.bg } : undefined}>
                      {on && <IconCheck size={12} strokeWidth={2.8} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A small lock tag for private tickets in lists and headers. */
export function PrivateTag({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold", className)} style={{ color: LOCK, background: `color-mix(in oklab, ${LOCK} 11%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${LOCK} 24%, transparent)` }}>
      <IconLock size={12} />
      Private
    </span>
  );
}

/**
 * The ticket view's "Who can see it" card: everyone, or the private list
 * (whoever logged it, the team, the people picked). Whoever logged it or an
 * admin who can open it changes it; the database checks again.
 */
export function TicketPrivacy({ t, team, canEdit, me }: { t: Ticket; team: string[]; canEdit: boolean; me: string }) {
  const people = usePeople();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ isPrivate: boolean; viewers: string[] }>({ isPrivate: Boolean(t.private), viewers: t.viewers ?? [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = [...new Set([t.loggedBy, ...team, ...(t.viewers ?? [])])].filter(Boolean);
  const name = (id: string) => people[id]?.name ?? "Someone";
  const why = (id: string) => (id === t.loggedBy ? "Logged it" : team.includes(id) ? "On it" : "Picked");
  const meLeft = draft.isPrivate && me !== t.loggedBy && !team.includes(me) && !draft.viewers.includes(me);

  const open = () => {
    setDraft({ isPrivate: Boolean(t.private), viewers: t.viewers ?? [] });
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await setTicketPrivacy(t.id, draft.isPrivate, draft.isPrivate ? draft.viewers : []);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setEditing(false);
  };

  return (
    <section className="glass-inset scroll-mt-3 rounded-[20px] p-4" id="ticket-privacy">
      <header className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">Who can see it</h3>
        {canEdit && !editing && (
          <button type="button" onClick={open} className="rounded-lg px-2 py-1 text-[12px] font-semibold text-forest-700 hover:bg-forest-50">
            Change
          </button>
        )}
      </header>
      {editing ? (
        <div className="grid gap-3">
          <PrivatePicker me={me} loggedBy={t.loggedBy} team={team} isPrivate={draft.isPrivate} viewers={draft.viewers} onChange={(isPrivate, viewers) => setDraft({ isPrivate, viewers })} disabled={busy} />
          {meLeft && <p className="rounded-xl bg-[rgb(251_244_225/0.9)] px-3 py-2 text-[12.5px] leading-snug text-[#5c4510] shadow-[inset_3px_0_0_#b45309]">You aren&rsquo;t on the list: once saved, you won&rsquo;t be able to open it either.</p>}
          {error && <p className="note-bad rounded-xl px-3 py-2 text-[12.5px]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} disabled={busy} className="rounded-xl px-3 py-2 text-[13px] font-semibold text-ink-2 hover:bg-paper/80">
              Cancel
            </button>
            <button type="button" onClick={save} disabled={busy} className="rounded-xl px-3.5 py-2 text-[13px] font-semibold text-paper transition-transform hover:-translate-y-0.5 disabled:opacity-60" style={{ background: draft.isPrivate ? LOCK : "var(--color-forest-700)" }}>
              {busy ? "Saving…" : draft.isPrivate ? "Keep it private" : "Open it to everyone"}
            </button>
          </div>
        </div>
      ) : t.private ? (
        <div className="grid gap-2.5">
          <p className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: LOCK }}>
            <IconLock size={15} className="mt-0.5 shrink-0" />
            Private: only these {list.length === 1 ? "one person" : `${list.length} people`} can open it. Not even other admins.
          </p>
          <ul className="grid gap-2">
            {list.map((id) => (
              <li key={id} className="flex items-center gap-2.5">
                <Avatar id={id} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-tight font-semibold text-ink">{name(id)}</span>
                  <span className="block text-[11.5px] text-ink-3">{why(id)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="flex items-start gap-2 text-[13px] leading-snug text-ink-2">
          <IconPeople size={15} className="mt-0.5 shrink-0 text-forest-700" />
          Everyone in the workspace.{canEdit ? " Make it private when it holds something confidential." : ""}
        </p>
      )}
    </section>
  );
}
