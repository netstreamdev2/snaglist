import type { Metadata } from "next";
import { Suspense } from "react";
import { DiaryBoard } from "@/components/diary/diary-board";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Diary" };

/** Reads the session, so it streams in behind <Suspense>. Diaries are personal: support sessions don't see them. */
async function DiaryPage() {
  const viewer = await getViewer();
  if (viewer.support) {
    return (
      <div className="glass mx-auto mt-10 grid max-w-xl place-items-center rounded-[28px] px-6 py-14 text-center">
        <p className="font-display text-[26px] text-ink">Diaries are personal.</p>
        <p className="mt-1 max-w-md text-[14px] text-ink-3">Everyone&rsquo;s diary is their own, so support sessions don&rsquo;t see them.</p>
      </div>
    );
  }
  return <DiaryBoard orgId={viewer.workspace!.id} me={viewer.id} isAdmin={viewer.role === "admin"} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="mx-auto h-[60dvh] max-w-[1480px]" />}>
      <DiaryPage />
    </Suspense>
  );
}
