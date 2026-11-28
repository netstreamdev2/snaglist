import type { Metadata } from "next";
import { DevBoard } from "@/components/dev/dev-board";

export const metadata: Metadata = { title: "Dev board" };

export default function Page() {
  return <DevBoard />;
}
