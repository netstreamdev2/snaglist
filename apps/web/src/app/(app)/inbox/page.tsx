import type { Metadata } from "next";
import { ComingNext } from "@/components/shell/coming-next";

export const metadata: Metadata = { title: "Inbox" };

export default function Page() {
  return <ComingNext href="/inbox" />;
}
