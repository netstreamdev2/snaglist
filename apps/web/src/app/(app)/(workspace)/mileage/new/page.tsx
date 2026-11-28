import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IconArrowRight } from "@/components/icons";
import { TripForm } from "@/components/trips/trip-form";
import { drivesForWork } from "@/lib/trip-purposes";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Log a trip" };

/** Technicians log a trip from the console: on the map or by hand. Everyone else goes back to the list. */
async function NewTrip() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  if (!drivesForWork(viewer.title) || viewer.support) redirect("/mileage");
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 pt-8 sm:px-8">
      <header className="rise">
        <Link href="/mileage" className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink-3 hover:text-forest-700">
          <IconArrowRight size={15} className="rotate-180" />
          Trips &amp; mileage
        </Link>
        <h1 className="font-display mt-3 text-[44px] leading-none tracking-[-0.02em] text-ink">
          Log a <em className="text-forest-700">trip</em>
        </h1>
        <p className="mt-3 max-w-xl text-[14.5px] text-ink-2">Pick the route on the map, or type the kilometres. Odometer photos and live start-and-arrive trips are on the phone.</p>
      </header>
      <TripForm me={viewer.id} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <NewTrip />
    </Suspense>
  );
}
