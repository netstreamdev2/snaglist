import type { Metadata } from "next";
import { CustomersDashboard } from "@/components/crm/customers-dashboard";
import { requireArea } from "@/lib/access";
import { loadClients } from "@/lib/clients-data";
import { loadDeals, loadLastContact } from "@/lib/deals-data";

export const metadata: Metadata = { title: "Customers" };

// Admins only (revenue and health). Checked before anything renders, so Users get a real redirect.
export const instant = false;

export default async function Page() {
  const viewer = await requireArea("operations");
  const orgId = viewer.workspace!.id;
  const [records, deals, lastContact] = await Promise.all([loadClients(orgId, { admin: true }), loadDeals(orgId), loadLastContact(orgId)]);
  return <CustomersDashboard records={records} deals={deals} lastContact={lastContact} />;
}
