import type { Metadata } from "next";
import { Suspense } from "react";
import { TaskBoard } from "@/components/tasks/task-board";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Tasks" };

/** Reads the session, so it streams in behind <Suspense> (Cache Components). Tasks are personal: support sessions don't see them. */
async function TasksPage() {
  const viewer = await getViewer();
  if (viewer.support) {
    return (
      <div className="glass mx-auto mt-10 grid max-w-xl place-items-center rounded-[28px] px-6 py-14 text-center">
        <p className="font-display text-[26px] text-ink">Tasks are personal.</p>
        <p className="mt-1 max-w-md text-[14px] text-ink-3">Everyone&rsquo;s task list is their own, so support sessions don&rsquo;t see them.</p>
      </div>
    );
  }
  return <TaskBoard orgId={viewer.workspace!.id} me={viewer.id} firstName={viewer.name.split(" ")[0] ?? ""} isAdmin={viewer.role === "admin"} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1480px] space-y-6"><div className="h-[120px]" /><div className="glass h-[96px] rounded-[22px] motion-safe:animate-pulse" /></div>}>
      <TasksPage />
    </Suspense>
  );
}
