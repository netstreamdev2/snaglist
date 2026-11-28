import type { Metadata } from "next";
import { SitesExplorer } from "@/components/places/sites-explorer";

export const metadata: Metadata = { title: "Sites & assets" };

export default function Page() {
  return <SitesExplorer />;
}
