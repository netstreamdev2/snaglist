import { Suspense } from "react";
import { LogTicket } from "@/components/tickets/intake/log-ticket";
import { StageLoading } from "@/components/tickets/intake/stage";
import { loadIntake } from "@/lib/server/intake-data";

/**
 * Log a ticket from inside the console: the stage comes up over the page
 * you were on (it stays behind, blurred), and leaving goes back to it.
 * The veil is up at once while the rest loads.
 */
async function Stage({ searchParams }: { searchParams: Promise<{ client?: string; desk?: string }> }) {
  const data = await loadIntake(searchParams);
  return <LogTicket variant="modal" {...data} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ client?: string; desk?: string }> }) {
  return (
    <Suspense fallback={<StageLoading variant="modal" />}>
      <Stage searchParams={searchParams} />
    </Suspense>
  );
}
