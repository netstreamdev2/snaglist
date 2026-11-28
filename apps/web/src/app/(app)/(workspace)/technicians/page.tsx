import type { Metadata } from "next";
import { TechniciansView } from "@/components/team/team-explorer";

export const metadata: Metadata = { title: "Technicians" };

export default function Page() {
  return <TechniciansView />;
}
