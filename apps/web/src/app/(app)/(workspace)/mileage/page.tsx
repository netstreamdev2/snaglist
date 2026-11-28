import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IconArrowDown, IconChevronRight } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { isMonth, loadMileage, METHOD_LABEL, shiftMonth, thisMonth, type TripMethod } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Mileage" };

const km = (n: number) => n.toLocaleString("en-ZA", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Read as the signed-in member: admins see everyone's trips, everyone else their own (RLS). */
async function MileageView({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const now = thisMonth();
  const asked = (await searchParams).month;
  const month = isMonth(asked) && asked <= now ? asked : now;
  const supabase = await createClient();
  const m = await loadMileage(supabase, viewer.workspace.id, month);
  if (!m) redirect("/dashboard");

  const admin = viewer.role === "admin";
  const top = Math.max(1, ...m.people.map((p) => p.km));
  const file = (format: "xlsx" | "pdf") => `/api/trips/export?org=${m.org.id}&month=${month}&format=${format}`;
  const methods = Object.keys(METHOD_LABEL) as TripMethod[];

  return (
    <div className="rise mx-auto w-full max-w-6xl px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="print-label text-ink-3">{admin ? "Everyone's trips" : "Your trips"} · {m.org.name}</p>
          <h1 className="font-display mt-2 text-[40px] leading-none tracking-[-0.02em] text-ink">
            Mileage, <em className="text-forest-700">{m.monthLabel}</em>
          </h1>
        </div>
        <nav aria-label="Month" className="flex items-stretch border border-sand-300 bg-paper">
          <Link href={`/mileage?month=${shiftMonth(month, -1)}`} className="grid w-11 place-items-center border-r border-sand-300 hover:bg-sand-50" aria-label="Previous month">
            <IconChevronRight className="size-4 rotate-180" />
          </Link>
          <span className="font-mono grid place-items-center px-4 text-[13px] text-ink">{month}</span>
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
      </header>

      <section className="card-lift mt-8 grid border border-sand-300 bg-paper sm:grid-cols-[1fr_auto]">
        <div className="grid grid-cols-3 divide-x divide-sand-200">
          <div className="px-5 py-4">
            <p className="print-label text-ink-3">Kilometres</p>
            <p className="font-mono mt-2 text-[30px] leading-none text-ink">{km(m.totalKm)}</p>
          </div>
          <div className="px-5 py-4">
            <p className="print-label text-ink-3">Trips</p>
            <p className="font-mono mt-2 text-[30px] leading-none text-ink">{m.trips.length}</p>
          </div>
          <div className="px-5 py-4">
            <p className="print-label text-ink-3">People</p>
            <p className="font-mono mt-2 text-[30px] leading-none text-ink">{m.people.length}</p>
          </div>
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

      <section className="mt-8">
        <h2 className="print-label text-ink-3">Per person</h2>
        {m.people.length === 0 ? (
          <p className="mt-3 border border-sand-300 bg-paper px-5 py-6 text-ink-3">No finished trips in {m.monthLabel}.</p>
        ) : (
          <ul className="mt-3 divide-y divide-sand-200 border border-sand-300 bg-paper">
            {m.people.map((p, i) => (
              <li key={p.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-3.5">
                <Avatar id={p.id} size={36} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{p.name}</p>
                  <div className="mt-2 flex h-2 w-full bg-sand-100" aria-hidden="true">
                    {methods.map((k) =>
                      p.byMethod[k] ? (
                        <span
                          key={k}
                          className={cn("grow-right h-full", k === "odometer" ? "bg-forest-700" : k === "photo" ? "bg-forest-500" : k === "route" ? "bg-sand-500" : "bg-ink-3")}
                          style={{ width: `${(p.byMethod[k]! / top) * 100}%`, ["--i" as string]: i }}
                          title={`${METHOD_LABEL[k]}: ${km(p.byMethod[k]!)} km`}
                        />
                      ) : null,
                    )}
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-ink-3">
                    {p.trips} trip{p.trips === 1 ? "" : "s"} · {methods.filter((k) => p.byMethod[k]).map((k) => `${METHOD_LABEL[k]} ${km(p.byMethod[k]!)}`).join(" · ")}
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
        <section className="mt-8">
          <h2 className="print-label text-ink-3">Every trip</h2>
          <div className="mt-3 overflow-x-auto border border-sand-300 bg-paper">
            <table className="w-full min-w-[760px] text-left text-[13.5px]">
              <thead className="bg-forest-800 text-paper">
                <tr>
                  {["Date", "Person", "Purpose", "Client · ticket", "How", "From → to", "Odometer", "Km"].map((h) => (
                    <th key={h} className={cn("print-label px-3 py-2.5 font-normal", h === "Km" && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-200">
                {[...m.trips].reverse().map((t) => (
                  <tr key={t.id} className="hover:bg-sand-50">
                    <td className="font-mono px-3 py-2.5 text-[12px] whitespace-nowrap text-ink-2">{t.date}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink">{t.person}</td>
                    <td className="px-3 py-2.5 text-ink-2">{t.purpose}</td>
                    <td className="px-3 py-2.5 text-ink-2">{[t.client, t.ticket].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-2">{METHOD_LABEL[t.method]}</td>
                    <td className="max-w-[240px] truncate px-3 py-2.5 text-ink-3" title={[t.from, t.to].filter(Boolean).join(" → ")}>
                      {t.from || t.to ? `${t.from ?? "?"} → ${t.to ?? "?"}` : "—"}
                    </td>
                    <td className="font-mono px-3 py-2.5 text-[12px] whitespace-nowrap text-ink-3">{t.startKm !== null && t.endKm !== null ? `${t.startKm} → ${t.endKm}` : "—"}</td>
                    <td className="font-mono px-3 py-2.5 text-right text-ink">{km(t.km)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  return (
    <Suspense fallback={null}>
      <MileageView searchParams={searchParams} />
    </Suspense>
  );
}
