import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IconArrowDown, IconCheck, IconChevronRight, IconPlus } from "@/components/icons";
import { OnTheRoad, TripList, TripsLive } from "@/components/trips/trip-list";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { isMonth, loadMileage, loadOpenTrips, METHOD_LABEL, shiftMonth, thisMonth, type TripMethod } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";
import { drivesForWork } from "@/lib/trip-purposes";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Trips & mileage" };

const km = (n: number) => n.toLocaleString("en-ZA", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const rand = (n: number) => `R ${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const METHOD_TONE: Record<TripMethod, string> = { odometer: "bg-forest-700", photo: "bg-forest-500", route: "bg-sand-500", manual: "bg-ink-3" };

/**
 * Trips and mileage on the console. Technicians log trips here too (on
 * the map or by hand; odometer photos stay on the phone), fix or delete
 * their own, and finish one that's on the road. Admins see everyone's.
 * Row-level security decides what each person reads; the page updates
 * live when anyone logs a trip, here or on the phone.
 */
async function TripsView({ searchParams }: { searchParams: Promise<{ month?: string; logged?: string }> }) {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const now = thisMonth();
  const { month: asked, logged } = await searchParams;
  // The confirmation after logging a trip (a short message from our own action; shown as text only).
  const done = typeof logged === "string" && logged.length <= 60 && /^[\d\s.,]+ km logged\.$/.test(logged) ? logged : null;
  const month = isMonth(asked) && asked <= now ? asked : now;
  const supabase = await createClient();
  const [m, open] = await Promise.all([loadMileage(supabase, viewer.workspace.id, month), loadOpenTrips(supabase, viewer.workspace.id)]);
  if (!m) redirect("/dashboard");

  const admin = viewer.role === "admin";
  const driver = drivesForWork(viewer.title) && !viewer.support;
  const readOnly = Boolean(viewer.support);
  const top = Math.max(1, ...m.people.map((p) => p.km));
  const file = (format: "xlsx" | "pdf") => `/api/trips/export?org=${m.org.id}&month=${month}&format=${format}`;
  const methods = Object.keys(METHOD_LABEL) as TripMethod[];
  const myKm = m.trips.filter((t) => t.personId === viewer.id).reduce((s, t) => s + t.km, 0);

  return (
    <div className="rise mx-auto grid w-full max-w-6xl gap-8 px-5 py-8 sm:px-8">
      <TripsLive orgId={m.org.id} />
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="print-label text-ink-3">
            {admin ? "Everyone's trips" : "Your trips"} · {m.org.name}
          </p>
          <h1 className="font-display mt-2 text-[40px] leading-none tracking-[-0.02em] text-ink">
            Trips &amp; mileage, <em className="text-forest-700">{m.monthLabel}</em>
          </h1>
        </div>
        <div className="flex flex-wrap items-stretch gap-3">
        {driver && (
          <Link href="/mileage/new" className="flex h-11 items-center gap-2 bg-forest-700 px-5 text-[14px] font-semibold text-paper transition-colors hover:bg-forest-800">
            <IconPlus size={17} />
            Log a trip
          </Link>
        )}
        <nav aria-label="Month" className="flex items-stretch border border-sand-300 bg-paper">
          <Link href={`/mileage?month=${shiftMonth(month, -1)}`} className="grid w-11 place-items-center border-r border-sand-300 hover:bg-sand-50" aria-label="Previous month">
            <IconChevronRight className="size-4 rotate-180" />
          </Link>
          <span className="grid place-items-center px-4 font-mono text-[13px] text-ink">{month}</span>
          {month < now ? (
            <Link href={`/mileage?month=${shiftMonth(month, 1)}`} className="grid w-11 place-items-center border-l border-sand-300 hover:bg-sand-50" aria-label="Next month">
              <IconChevronRight className="size-4" />
            </Link>
          ) : (
            <span className="grid w-11 place-items-center border-l border-sand-300 text-ink-3 opacity-40" aria-hidden="true">
              <IconChevronRight className="size-4" />
            </span>
          )}
        </nav>
        </div>
      </header>

      {done && (
        <p role="status" className="toast-in flex items-center gap-3 bg-forest-800 px-5 py-3.5 text-paper">
          <span className="grid size-7 place-items-center bg-sand-400 text-forest-950">
            <IconCheck size={16} strokeWidth={2.4} />
          </span>
          <span className="font-semibold">Trip saved: {done}</span>
          <Link href={`/mileage?month=${month}`} className="ml-auto text-[13px] text-sand-300 hover:text-paper">
            Dismiss
          </Link>
        </p>
      )}

      {open.length > 0 && <OnTheRoad trips={open} me={viewer.id} readOnly={readOnly} />}

      <section className="card-lift grid border border-sand-300 bg-paper sm:grid-cols-[1fr_auto]">
        <div className="grid grid-cols-2 divide-x divide-sand-200 sm:grid-cols-4">
          {[
            ["Kilometres", km(m.totalKm)],
            ["Trips", String(m.trips.length)],
            ["People", String(m.people.length)],
            m.rate ? [`Claim · R${m.rate.toFixed(2)}/km`, rand(m.totalKm * m.rate)] : [admin ? "Yours" : "This month", km(admin ? myKm : m.totalKm)],
          ].map(([label, value]) => (
            <div key={label} className="px-5 py-4">
              <p className="print-label text-ink-3">{label}</p>
              <p className="mt-2 font-mono text-[28px] leading-none text-ink">{value}</p>
            </div>
          ))}
        </div>
        <div className="flex border-t border-sand-300 sm:border-t-0 sm:border-l">
          {(["xlsx", "pdf"] as const).map((f) => (
            <a key={f} href={file(f)} download className={cn("flex flex-1 items-center justify-center gap-2 px-6 py-4 text-[14px] font-semibold", f === "xlsx" ? "bg-forest-700 text-paper hover:bg-forest-800" : "text-ink hover:bg-sand-50")}>
              <IconArrowDown className="size-4" />
              {f === "xlsx" ? "Excel" : "PDF"}
            </a>
          ))}
        </div>
      </section>

      <section>
        <h2 className="print-label text-ink-3">Per person</h2>
        {m.people.length === 0 ? (
          <p className="mt-3 border border-sand-300 bg-paper px-5 py-6 text-ink-3">No finished trips in {m.monthLabel}{driver && month === now ? ". Log one above, or start one on the phone." : "."}</p>
        ) : (
          <ul className="mt-3 divide-y divide-sand-200 border border-sand-300 bg-paper">
            {m.people.map((p, i) => (
              <li key={p.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-3.5">
                <Avatar id={p.id} size={36} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{p.name}</p>
                  <div className="mt-2 flex h-2 w-full bg-sand-100" aria-hidden="true">
                    {methods.map((k) =>
                      p.byMethod[k] ? <span key={k} className={cn("grow-right h-full", METHOD_TONE[k])} style={{ width: `${(p.byMethod[k]! / top) * 100}%`, ["--i" as string]: i }} title={`${METHOD_LABEL[k]}: ${km(p.byMethod[k]!)} km`} /> : null,
                    )}
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-ink-3">
                    {p.trips} trip{p.trips === 1 ? "" : "s"} ·{m.rate ? <b className="font-semibold text-forest-800"> {rand(p.km * m.rate)} claim ·</b> : null}{" "}
                    {methods
                      .filter((k) => p.byMethod[k])
                      .map((k) => `${METHOD_LABEL[k]} ${km(p.byMethod[k]!)}`)
                      .join(" · ")}
                  </p>
                </div>
                <p className="font-mono text-[18px] text-forest-800">
                  {km(p.km)} <span className="text-[11px] text-ink-3">km</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {m.trips.length > 0 && (
        <section>
          <h2 className="print-label text-ink-3">Every trip{driver ? " · edit or delete your own" : ""}</h2>
          <div className="mt-3">
            <TripList trips={m.trips} me={viewer.id} readOnly={readOnly} />
          </div>
        </section>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ month?: string; logged?: string }> }) {
  return (
    <Suspense fallback={null}>
      <TripsView searchParams={searchParams} />
    </Suspense>
  );
}
