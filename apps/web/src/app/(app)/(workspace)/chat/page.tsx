import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ChatApp } from "@/components/chat/chat-app";
import { IconLock } from "@/components/icons";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Chat" };

/** The workspace's chat, as the signed-in person. Snaglist support reads channels only with a chat grant, never DMs, and never posts. */
async function ChatForViewer() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  if (viewer.support && !viewer.support.includeChat) {
    return (
      <div className="glass panel-in grid min-h-[420px] place-items-center rounded-[26px] p-8 text-center">
        <div>
          <span className="mx-auto grid size-14 place-items-center rounded-[18px] bg-forest-50 text-forest-700">
            <IconLock size={26} />
          </span>
          <h1 className="mt-5 font-display text-[28px] leading-tight text-ink">Chat isn&rsquo;t part of this support access</h1>
          <p className="mt-2 max-w-md text-[14.5px] text-ink-2">{viewer.workspace.name}&rsquo;s admins opened access without chat. Ask them to include it if you need to see messages.</p>
        </div>
      </div>
    );
  }
  return <ChatApp me={viewer.id} orgId={viewer.workspace.id} orgName={viewer.workspace.name} readOnly={Boolean(viewer.support)} />;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="-mb-24 flex h-[calc(100dvh-8.5rem)] gap-3 lg:-mb-8 lg:h-[calc(100dvh-128px)]" aria-busy="true">
          <div className="glass-dark hidden w-[292px] shrink-0 rounded-[26px] md:block" />
          <div className="glass flex-1 rounded-[26px]" />
        </div>
      }
    >
      <ChatForViewer />
    </Suspense>
  );
}
