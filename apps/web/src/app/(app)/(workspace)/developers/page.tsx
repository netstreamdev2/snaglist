import type { Metadata } from "next";
import { TeamLive } from "@/components/team/team-live";

export const metadata: Metadata = { title: "Developers" };

export default function Page() {
  return <TeamLive team="developers" />;
}
