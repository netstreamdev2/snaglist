import type { Metadata } from "next";
import { ComingNext } from "@/components/shell/coming-next";

export const metadata: Metadata = { title: "Dev board" };

export default function Page() {
  return <ComingNext href="/dev" />;
}
