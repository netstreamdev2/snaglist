import type { Metadata } from "next";
import { ComingNext } from "@/components/shell/coming-next";

export const metadata: Metadata = { title: "Field jobs" };

export default function Page() {
  return <ComingNext href="/field" />;
}
