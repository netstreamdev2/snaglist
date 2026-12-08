import type { Metadata } from "next";
import { Suspense } from "react";
import { LogTicket } from "@/components/tickets/intake/log-ticket";
import { StageLoading } from "@/components/tickets/intake/stage";
import { loadIntake } from "@/lib/server/intake-data";

export const metadata: Metadata = { title: "Log a ticket" };

/**
 * Log a ticket, opened directly (a link, a refresh): the stage takes over
 * the screen, and leaving goes to All tickets. Opened from inside the
 * console it comes up over the page you were on instead: see
 * ../../@modal/(.)tickets/new.
 */
async function NewTicket({ searchParams }: { searchParams: Promise<{ client?: string; desk?: string }> }) {
  const data = await loadIntake(searchParams);
  return <LogTicket variant="page" {...data} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ client?: string; desk?: string }> }) {
  return (
    <Suspense fallback={<StageLoading variant="page" />}>
      <NewTicket searchParams={searchParams} />
    </Suspense>
  );
}
