"use client";

import { PrivatePicker } from "@/components/tickets/private-picker";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AiMark } from "@/components/brand/ai-mark";
import { GlassIcon, HUE } from "@/components/dashboard/glass";
import { IconAlert, IconCheck, IconHardHat, IconSearch, IconShield, IconSliders, IconTicket, IconTimer, type IconProps } from "@/components/icons";
import { useLive, usePeople } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { kitFor } from "@/lib/kits";
import type { Desk } from "@/lib/ticket-intake";
import { AI_HUE, ByMark, Panel, StepHead, type By } from "./bits";
import { burstFrom } from "./fx";

/*
 * Step 5: what kind of work, and who's on it. The category is filled in
 * from the words and Snag AI's read. Admins put anyone on it: people wear
 * their own kit colour as a band that widens under the pointer; whoever's
 * title fits the desk and has least on glows as Suggested. Everyone else
 * takes it themselves or leaves it for an admin. One screen: categories in
 * a column beside the people, whose list scrolls inside its panel.
 */

const CATEGORY_LOOK: Record<string, { icon: (p: IconProps) => ReactNode; hue: string }> = {
  Incident: { icon: IconAlert, hue: HUE.brick },
  Problem: { icon: IconSearch, hue: HUE.plum },
  "Change Management": { icon: IconSliders, hue: HUE.harbour },
  Installation: { icon: IconHardHat, hue: HUE.ochre },
  "Preventative Maintenance": { icon: IconShield, hue: HUE.teal },
  "Follow up": { icon: IconTimer, hue: HUE.olive },
};
export const categoryLook = (name: string) => CATEGORY_LOOK[name] ?? { icon: IconTicket, hue: HUE.claret };

/** Whose job a desk usually is, by job title (for "Suggested"). */
const FITS: Record<Desk, RegExp> = { support: /support|service desk|help ?desk/i, field: /technician|field/i, dev: /develop|programmer/i };

export function useSuggested(desk: Desk) {
  const people = usePeople();
  const { tickets } = useLive();
  const staff = useMemo(() => Object.values(people).filter((p) => /^[0-9a-f-]{36}$/.test(p.id)), [people]);
  const load = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tickets) if (t.status !== "done" && !t.closedAt) for (const id of t.team?.length ? t.team : [t.assignee]) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [tickets]);
  const suggested = useMemo(() => {
    const fit = staff.filter((p) => FITS[desk].test(p.role));
    return (fit.length ? fit : staff).reduce<string | null>((best, p) => (!best || (load.get(p.id) ?? 0) < (load.get(best) ?? 0) ? p.id : best), null);
  }, [desk, staff, load]);
  return { staff, load, suggested };
}

export function TeamStep({
  desk,
  hue,
  categories,
  category,
  categoryBy,
  onCategory,
  isAdmin,
  me,
  team,
  lead,
  onTeam,
  isPrivate,
  viewers,
  admins,
  onPrivacy,
}: {
  desk: Desk;
  hue: string;
  categories: string[];
  category: string | null;
  categoryBy: By;
  onCategory: (c: string | null, el?: HTMLElement) => void;
  isAdmin: boolean;
  me: string;
  team: string[];
  lead: string | null;
  onTeam: (team: string[], lead: string | null, el?: HTMLElement) => void;
  isPrivate: boolean;
  viewers: string[];
  admins: string[];
  onPrivacy: (isPrivate: boolean, viewers: string[]) => void;
}) {
  const { staff, load, suggested } = useSuggested(desk);
  const [q, setQ] = useState("");
  const rows = staff
    .filter((p) => !q || `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested) || (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.name.localeCompare(b.name));
  const toggle = (id: string, el: HTMLElement) => {
    const next = team.includes(id) ? team.filter((x) => x !== id) : team.length >= 12 ? team : [...team, id];
    onTeam(next, lead && next.includes(lead) ? lead : (next[0] ?? null), team.includes(id) ? undefined : el);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <StepHead n={5} of={6} title="Who's on it?" hint={isAdmin ? "What kind of work it is, and everyone the job needs. The first one you tick leads it." : "What kind of work it is, and whether you'll take it. Admins assign others."} />

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
      <Panel className="stage-scroll grid min-h-0 content-start gap-3">
        <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">
          Category <ByMark by={categoryBy} />
        </p>
        <div role="radiogroup" aria-label="Category" className="grid grid-cols-2 gap-2 lg:grid-cols-1">
          {categories.map((c) => {
            const on = category === c;
            const auto = on && (categoryBy === "ai" || categoryBy === "spotted");
            const look = categoryLook(c);
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={(e) => {
                  if (!on) burstFrom(e.currentTarget, look.hue, 10);
                  onCategory(on && categoryBy === "you" ? null : c, on ? undefined : e.currentTarget);
                }}
                className={cn("group flex min-h-[50px] items-center gap-3 rounded-2xl px-3 py-2 text-left transition-[box-shadow,background-color,translate] duration-300 hover:-translate-y-0.5", on ? "" : "glass-inset")}
                style={on ? ({ background: `color-mix(in oklab, ${look.hue} ${auto ? 9 : 14}%, rgb(255 253 249 / 0.92))`, boxShadow: `inset 0 0 0 ${auto ? 1.5 : 2}px color-mix(in oklab, ${auto ? AI_HUE : look.hue} ${auto ? 50 : 90}%, transparent), 0 12px 26px -14px ${look.hue}` } as CSSProperties) : undefined}
              >
                <GlassIcon hue={look.hue} size={36}>
                  <look.icon size={16} />
                </GlassIcon>
                <span className="min-w-0 flex-1 text-[13.5px] leading-tight font-semibold text-ink">{c}</span>
                {on && (auto ? <AiMark size={15} node={AI_HUE} className="shrink-0" /> : <IconCheck size={16} strokeWidth={2.4} className="shrink-0 [animation:pop-in_.35s_var(--ease-soft)_both]" style={{ color: look.hue }} />)}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">Who can see it</p>
        <PrivatePicker me={me} team={team} isPrivate={isPrivate} viewers={viewers} onChange={onPrivacy} admins={admins} />
      </Panel>

      <Panel className="flex min-h-0 flex-col gap-3">
        <p className="shrink-0 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">Who&rsquo;s on it</p>
        {isAdmin ? (
          <>
            <label className="glass-inset flex h-12 shrink-0 items-center gap-2.5 rounded-2xl px-4 transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-forest-700)]">
              <IconSearch size={17} className="shrink-0 text-ink-3" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${staff.length} people by name or title`} className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] outline-none" />
              {team.length > 0 && <span className="font-mono text-[11.5px] text-ink-3">{team.length} on it</span>}
            </label>
            <div className="stage-scroll -mx-1 grid min-h-0 flex-1 content-start gap-2 p-1 sm:grid-cols-2">
              {rows.map((p, i) => {
                const on = team.includes(p.id);
                const n = load.get(p.id) ?? 0;
                const kit = kitFor(p.id);
                const loadTone = n >= 4 ? "#b3261e" : n >= 3 ? "#b45309" : "#1f7a4d";
                const isSuggested = p.id === suggested;
                return (
                  <div
                    key={p.id}
                    className={cn("group relative flex items-center gap-3 overflow-hidden rounded-2xl py-2.5 pr-2.5 pl-4 transition-[box-shadow,background-color,translate] duration-300 hover:-translate-y-0.5 [animation:rise_.4s_var(--ease-soft)_both]", on ? "bg-paper/95" : "glass-inset", isSuggested && !on && "aura")}
                    style={{ animationDelay: `${Math.min(i, 10) * 35}ms`, ...(on ? { boxShadow: `inset 0 0 0 2px ${kit.bg}, 0 12px 26px -14px ${kit.bg}` } : isSuggested ? ({ "--a": `color-mix(in oklab, ${hue} 60%, transparent)` } as CSSProperties) : {}) }}
                  >
                    {/* Their kit, as a band that widens under the pointer */}
                    <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 transition-[width] duration-500", on ? "w-2" : "w-1 group-hover:w-2.5")} style={{ background: `linear-gradient(180deg, ${kit.bg}, ${kit.away})` }} />
                    <button type="button" onClick={(e) => toggle(p.id, e.currentTarget)} role="checkbox" aria-checked={on} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="transition-transform duration-300 group-hover:scale-110">
                        <Avatar id={p.id} size={38} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="text-[14px] leading-snug font-semibold text-ink">{p.id === me ? `${p.name} (you)` : p.name}</span>
                          {isSuggested && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-px text-[10.5px] font-semibold text-paper" style={{ background: hue }}>
                              <AiMark size={10} node="#c6f36b" /> Suggested
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-2 text-[12px] text-ink-3">
                          <span className="truncate">{p.role || "No title"}</span>
                          <span className="flex shrink-0 items-center gap-[3px]" title={`${n} open`}>
                            {[0, 1, 2, 3, 4].map((k) => (
                              <span key={k} className="size-[6px] rounded-full" style={{ background: k < n ? loadTone : "rgb(16 36 31 / 0.12)" }} />
                            ))}
                            <span className="ml-1 font-mono text-[10px]" style={{ color: loadTone }}>
                              {n ? `${n} open` : "free"}
                            </span>
                          </span>
                        </span>
                      </span>
                      <span className={cn("grid size-6 shrink-0 place-items-center rounded-lg transition-colors", on ? "text-paper" : "shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.2)]")} style={on ? { background: kit.bg } : undefined}>
                        {on && <IconCheck size={14} strokeWidth={2.6} className="[animation:pop-in_.3s_var(--ease-soft)_both]" />}
                      </span>
                    </button>
                    {on && team.length > 1 && (
                      <button type="button" onClick={() => onTeam(team, p.id)} className={cn("shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold", lead === p.id ? "bg-forest-900 text-paper" : "bg-[rgb(16_36_31/0.06)] text-ink-3 hover:text-ink")}>
                        {lead === p.id ? "Lead" : "Make lead"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div role="radiogroup" aria-label="Who's on it" className="grid gap-3 sm:grid-cols-2">
            {[
              { on: team.includes(me), label: "I'll take it", hint: "You're on it and its SLA is yours", pick: (el: HTMLElement) => onTeam([me], me, el) },
              { on: !team.length, label: "Leave it for an admin", hint: "An admin sees it at once and assigns it", pick: () => onTeam([], null) },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={o.on}
                onClick={(e) => {
                  if (!o.on) burstFrom(e.currentTarget, hue, 10);
                  o.pick(e.currentTarget);
                }}
                className={cn("rounded-2xl p-5 text-left transition-[box-shadow,background-color,translate] duration-300 hover:-translate-y-0.5", o.on ? "bg-paper/95" : "glass-inset")}
                style={o.on ? { boxShadow: `inset 0 0 0 2px ${hue}, 0 12px 26px -14px ${hue}` } : undefined}
              >
                <span className="block text-[16px] font-semibold text-ink">{o.label}</span>
                <span className="mt-0.5 block text-[13px] text-ink-3">{o.hint}</span>
              </button>
            ))}
          </div>
        )}
      </Panel>
      </div>
    </div>
  );
}
