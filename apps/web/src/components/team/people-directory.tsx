"use client";

import Link from "next/link";
import { useDeferredValue, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import type { Person } from "@/lib/people";
import { roleLabels } from "@/lib/roles";
import { useFlip } from "@/lib/use-flip";
import { IconArrowRight, IconBadge, IconClose, IconSearch, IconShield } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";

/* ─────────────────────────────────────────────────────────────
   People, on real data: everyone in the workspace, and the
   Management & Admins in it. Admins come from the role; management
   comes from job titles the admins flagged. Neither list grants
   anything: what a person can open is decided by their role, on
   the server and in the database.
   ───────────────────────────────────────────────────────────── */

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

function Avatar({ person, size = "md" }: { person: Person; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center font-semibold",
        size === "lg" ? "size-14 text-[17px]" : "size-10 text-[13px]",
        person.role === "admin" ? "bg-forest-800 text-sand-400" : person.management ? "bg-sand-400 text-forest-950" : "bg-forest-100 text-forest-800",
      )}
    >
      {initials(person.name)}
    </span>
  );
}

function Tags({ person }: { person: Person }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {person.management && <span className="print-label inline-flex h-6 items-center border border-[#c9a54a] bg-[#fbf4e1] px-1.5 text-[#6b5114]">Management</span>}
      <span className={cn("print-label inline-flex h-6 items-center border px-1.5", person.role === "admin" ? "border-forest-700 bg-forest-800 text-paper" : "border-sand-300 bg-sand-50 text-ink-2")}>{roleLabels[person.role]}</span>
    </span>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="print-label flex items-center gap-2 text-ink-3">
        {tone && <span aria-hidden="true" className={cn("size-2", tone)} />}
        {label}
      </p>
      <p className="mt-2 text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink">
        <Odometer value={String(value)} />
      </p>
    </div>
  );
}

const isLead = (p: Person) => p.role === "admin" || p.management;

/* ── Everyone ──────────────────────────────────────────────── */

type Filter = "all" | "leads" | "users";

export function PeopleView({ people, orgName, meId }: { people: Person[]; orgName: string; meId: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim().toLowerCase());

  const tabs: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "Everyone", n: people.length },
    { key: "leads", label: "Management & Admins", n: people.filter(isLead).length },
    { key: "users", label: "Users", n: people.filter((p) => p.role === "user").length },
  ];

  const shown = people.filter(
    (p) =>
      (filter === "all" || (filter === "leads" ? isLead(p) : p.role === "user")) &&
      (!q || p.name.toLowerCase().includes(q) || (p.title ?? "").toLowerCase().includes(q) || roleLabels[p.role].toLowerCase().includes(q)),
  );
  const flip = useFlip(shown.map((p) => p.id).join("|"));

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">People</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Every<span className="display-italic text-forest-700">one.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">Everyone in {orgName}, with their role and job title.</p>
      </header>

      <section aria-label="At a glance" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:1]">
        <Stat label="People" value={people.length} />
        <Stat label="Admins" value={people.filter((p) => p.role === "admin").length} tone="bg-forest-800" />
        <Stat label="Management" value={people.filter((p) => p.management).length} tone="bg-[#c9a54a]" />
        <Stat label="Users" value={people.filter((p) => p.role === "user").length} tone="bg-forest-200" />
      </section>

      <div className="rise flex flex-wrap items-end justify-between gap-4 border-b border-sand-300 [--i:2]">
        <div role="tablist" aria-label="Show" className="flex overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={filter === t.key}
              onClick={() => setFilter(t.key)}
              className={cn("relative flex h-11 shrink-0 items-center gap-2 px-4 text-[14px] font-medium transition-colors first:pl-0", filter === t.key ? "text-ink" : "text-ink-3 hover:text-ink")}
            >
              {t.label}
              <span className={cn("code-tag text-[11px]", filter === t.key ? "text-forest-700" : "text-ink-3")}>
                <Odometer value={String(t.n)} />
              </span>
              <span
                aria-hidden="true"
                className={cn("absolute right-4 bottom-[-1px] h-[2px] origin-left bg-forest-700 transition-transform duration-300", filter === t.key ? "scale-x-100" : "scale-x-0", t.key === "all" ? "left-0" : "left-4")}
              />
            </button>
          ))}
        </div>
        <label className="relative mb-2 flex h-10 w-full items-center border border-sand-300 bg-paper focus-within:border-forest-700 sm:w-72">
          <IconSearch size={16} className="ml-3 shrink-0 text-ink-3" />
          <span className="sr-only">Search people</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, title or role" className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[13.5px] text-ink outline-none placeholder:text-ink-3/80" />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="mr-2 grid size-6 place-items-center text-ink-3 hover:text-ink">
              <IconClose size={14} />
            </button>
          )}
        </label>
      </div>

      {shown.length ? (
        <ul className="paper-edge divide-y divide-sand-300/60 bg-paper" aria-label="People">
          {shown.map((p) => (
            <li key={p.id} ref={flip(p.id)} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-sand-50/70 sm:grid-cols-[auto_minmax(0,1fr)_auto_9rem]">
              <Avatar person={p} />
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-semibold text-ink">
                  {p.name}
                  {p.id === meId && <span className="font-normal text-ink-3"> (you)</span>}
                </span>
                <span className="block truncate text-[13px] text-ink-3">{p.title ?? "No title yet"}</span>
              </span>
              <span className="col-start-2 sm:col-start-auto">
                <Tags person={p} />
              </span>
              <span className="code-tag hidden text-right text-[11px] text-ink-3 sm:block">Joined {p.joined}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="paper-edge panel-in bg-paper px-5 py-10 text-center text-sm text-ink-3">Nobody matches &ldquo;{query}&rdquo;.</p>
      )}
    </div>
  );
}

/* ── Management & Admins ───────────────────────────────────── */

function LeadCard({ person, note, index, me }: { person: Person; note: string; index: number; me: boolean }) {
  return (
    <li className="paper-edge card-lift rise flex flex-col bg-paper" style={{ "--i": index + 3 } as CSSProperties}>
      <div className="flex items-start gap-4 p-5">
        <Avatar person={person} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[21px] leading-tight font-[450] text-ink">
            {person.name}
            {me && <span className="font-sans text-[13px] font-normal text-ink-3"> (you)</span>}
          </p>
          <p className="mt-0.5 truncate text-[13.5px] text-ink-2">{person.title ?? "No title yet"}</p>
          <div className="mt-2.5">
            <Tags person={person} />
          </div>
        </div>
      </div>
      <p className="mt-auto border-t border-sand-300/70 px-5 py-3 text-[12.5px] text-ink-3">{note}</p>
    </li>
  );
}

export function ManagementView({ people, orgName, meId, managementTitles, isAdmin }: { people: Person[]; orgName: string; meId: string; managementTitles: string[]; isAdmin: boolean }) {
  const admins = people.filter((p) => p.role === "admin");
  const managers = people.filter((p) => p.role !== "admin" && p.management);

  return (
    <div className="mx-auto max-w-[1480px] space-y-7">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">People</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Management <span className="display-italic text-forest-700">&amp; Admins.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">Who runs {orgName}, and who runs it in Snaglist.</p>
      </header>

      <section aria-label="How this list is made" className="rise grid gap-3 md:grid-cols-2 [--i:1]">
        <div className="flex items-start gap-3 border-l-2 border-forest-800 bg-forest-950/[0.04] px-4 py-3">
          <IconShield size={18} className="mt-0.5 shrink-0 text-forest-700" />
          <p className="text-[13.5px] text-ink-2">
            <strong className="font-semibold text-ink">Admins</strong> have the Admin role: they invite people, set roles and titles, see Management and Administration, and decide on support access.
          </p>
        </div>
        <div className="flex items-start gap-3 border-l-2 border-[#c9a54a] bg-[#fbf4e1]/70 px-4 py-3">
          <IconBadge size={18} className="mt-0.5 shrink-0 text-[#8a6a1c]" />
          <div className="min-w-0 text-[13.5px] text-ink-2">
            <p>
              <strong className="font-semibold text-ink">Management</strong> is anyone whose job title is marked as management. It&rsquo;s a label: it gives no extra access.
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-1.5">
              {managementTitles.length ? (
                managementTitles.map((t) => (
                  <span key={t} className="inline-flex h-6 items-center border border-[#e2cc8f] bg-paper px-1.5 text-[12px] text-[#5c4510]">
                    {t}
                  </span>
                ))
              ) : (
                <span className="text-xs text-ink-3">No titles are marked as management yet.</span>
              )}
              {isAdmin && (
                <Link href="/administration#titles" className="group ml-1 inline-flex items-center gap-1 text-[12.5px] font-semibold text-forest-700 underline-offset-4 hover:underline">
                  Change titles
                  <IconArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                </Link>
              )}
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="admins-title" className="space-y-3">
        <h2 id="admins-title" className="rise flex items-baseline gap-2 font-display text-[24px] font-[450] text-ink [--i:2]">
          Admins <span className="code-tag text-[13px] text-ink-3">{admins.length}</span>
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {admins.map((p, i) => (
            <LeadCard key={p.id} person={p} index={i} me={p.id === meId} note={p.management ? "Admin, and holds a management title." : "Runs the workspace in Snaglist."} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="mgmt-title" className="space-y-3">
        <h2 id="mgmt-title" className="rise flex items-baseline gap-2 font-display text-[24px] font-[450] text-ink [--i:3]">
          Management <span className="code-tag text-[13px] text-ink-3">{managers.length}</span>
        </h2>
        {managers.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {managers.map((p, i) => (
              <LeadCard key={p.id} person={p} index={i + admins.length} me={p.id === meId} note="Management title · User role in Snaglist." />
            ))}
          </ul>
        ) : (
          <p className="paper-edge rise bg-paper px-5 py-6 text-[13.5px] text-ink-3 [--i:4]">
            Nobody besides the admins holds a management title.
            {isAdmin && " Mark a title as management in Administration → Roles & access."}
          </p>
        )}
      </section>
    </div>
  );
}
