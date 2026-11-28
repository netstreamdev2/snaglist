import type { Metadata } from "next";
import { TicketsExplorer } from "@/components/tickets/tickets-explorer";

export const metadata: Metadata = { title: "All tickets" };

export default function Page() {
  return <TicketsExplorer />;
}
