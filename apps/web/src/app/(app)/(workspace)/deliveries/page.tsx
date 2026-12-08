import type { Metadata } from "next";
import { DeliveriesBoard } from "@/components/ops/ops-board";
import { requireArea } from "@/lib/access";
import { loadOpsPage } from "@/lib/server/ops-data";

export const metadata: Metadata = { title: "Deliveries" };

// Operations and Admins (and support with a live grant, read only). Checked before anything renders.
export const instant = false;

export default async function Page() {
  const viewer = await requireArea("operations");
  const orgId = viewer.workspace!.id;
  return <DeliveriesBoard orgId={orgId} initial={await loadOpsPage(orgId)} readOnly={Boolean(viewer.support)} />;
}
