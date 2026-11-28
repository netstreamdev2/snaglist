import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ManagementView } from "@/components/team/people-directory";
import { loadPeople } from "@/lib/people";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Management & Admins" };

/** Admins by role, management by flagged job title. Read through row-level security. */
async function Leads() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const { people, managementTitles } = await loadPeople(viewer.workspace.id);
  return <ManagementView people={people} orgName={viewer.workspace.name} meId={viewer.id} managementTitles={managementTitles} isAdmin={viewer.role === "admin"} />;
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Leads />
    </Suspense>
  );
}
