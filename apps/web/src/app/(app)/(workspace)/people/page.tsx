import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PeopleView } from "@/components/team/people-directory";
import { loadPeople } from "@/lib/people";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Everyone" };

/** Read as the signed-in member: row-level security returns only their own workspace's people. */
async function Everyone() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const { people } = await loadPeople(viewer.workspace.id);
  return <PeopleView people={people} orgName={viewer.workspace.name} meId={viewer.id} />;
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Everyone />
    </Suspense>
  );
}
