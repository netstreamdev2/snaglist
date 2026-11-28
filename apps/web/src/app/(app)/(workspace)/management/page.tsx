import type { Metadata } from "next";
import { Management } from "@/components/org/management";
import { requireArea } from "@/lib/access";

export const metadata: Metadata = { title: "Management" };

// Admins and platform super admins only. Checked before anything renders, so Users get a real redirect.
export const instant = false;

export default async function Page() {
  await requireArea("management");
  return <Management />;
}
