import type { Metadata } from "next";
import { ClientsExplorer } from "@/components/places/clients-explorer";

export const metadata: Metadata = { title: "Clients" };

export default function Page() {
  return <ClientsExplorer />;
}
