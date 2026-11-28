import type { Metadata } from "next";
import { DevelopersView } from "@/components/team/team-explorer";

export const metadata: Metadata = { title: "Developers" };

export default function Page() {
  return <DevelopersView />;
}
