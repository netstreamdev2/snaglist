import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Management } from "@/components/org/management";
import { requireArea } from "@/lib/access";
import { loadMileage, thisMonth } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Management" };

// Admins and platform super admins only. Checked before anything renders, so Users get a real redirect.
export const instant = false;

export default async function Page() {
  await requireArea("management");
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const m = await loadMileage(await createClient(), viewer.workspace.id, thisMonth());
  return <Management orgName={viewer.workspace.name} km={m?.totalKm ?? 0} />;
}
