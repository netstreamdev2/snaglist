import type { Metadata } from "next";
import { ComingNext } from "@/components/shell/coming-next";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return <ComingNext href="/reports" />;
}
