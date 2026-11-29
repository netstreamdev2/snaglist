import type { Metadata } from "next";
import { Suspense } from "react";
import { SitesBook } from "@/components/clients/sites-book";
import { loadClients } from "@/lib/clients-data";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Sites" };

/** Reads the session and the database, so it streams in behind <Suspense> (Cache Components). */
async function SitesPage() {
  const viewer = await getViewer();
  const records = await loadClients(viewer.workspace!.id);
  return <SitesBook records={records} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1480px] space-y-6"><div className="h-[120px]" /><div className="paper-edge h-[96px] motion-safe:animate-pulse bg-paper/60" /></div>}>
      <SitesPage />
    </Suspense>
  );
}
