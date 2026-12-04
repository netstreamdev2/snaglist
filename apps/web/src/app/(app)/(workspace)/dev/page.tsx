import type { Metadata } from "next";
import { DevLive } from "@/components/dev/dev-live";

export const metadata: Metadata = { title: "Dev board" };

export default function Page() {
  return <DevLive />;
}
