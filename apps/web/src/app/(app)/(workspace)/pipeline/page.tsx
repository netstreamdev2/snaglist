import type { Metadata } from "next";
import { PipelineBoard } from "@/components/crm/pipeline-board";
import { requireArea } from "@/lib/access";
import { loadClients } from "@/lib/clients-data";
import { loadDeals } from "@/lib/deals-data";

export const metadata: Metadata = { title: "Pipeline" };

// Admins only (commercial). Checked before anything renders, so Users get a real redirect.
export const instant = false;

export default async function Page() {
  const viewer = await requireArea("operations");
  const orgId = viewer.workspace!.id;
  const [deals, records] = await Promise.all([loadDeals(orgId), loadClients(orgId, { admin: true })]);
  return <PipelineBoard deals={deals} records={records} readOnly={Boolean(viewer.support)} />;
}
