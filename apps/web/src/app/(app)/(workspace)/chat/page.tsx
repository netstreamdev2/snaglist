import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatApp } from "@/components/chat/chat-app";
import { people } from "@/lib/mock-data";
import { getViewer } from "@/lib/viewer";
import { IconLock } from "@/components/icons";

export const metadata: Metadata = { title: "Chat" };

/** Match the signed-in person to someone in the (demo) organisation. */
async function ChatForViewer() {
  const viewer = await getViewer();
  // Snaglist support: chat only if the workspace's admins included it, and never as someone else.
  if (viewer.support && !viewer.support.includeChat) {
    return (
      <div className="paper-edge panel-in grid min-h-[420px] place-items-center bg-paper p-8 text-center">
        <div>
          <span className="mx-auto grid size-14 place-items-center bg-forest-50 text-forest-700">
            <IconLock size={26} />
          </span>
          <h1 className="mt-5 font-display text-[28px] leading-tight text-ink">Chat isn&rsquo;t part of this support access</h1>
          <p className="mt-2 max-w-md text-[14.5px] text-ink-2">{viewer.workspace?.name}&rsquo;s admins opened access without chat. Ask them to include it if you need to see messages.</p>
        </div>
      </div>
    );
  }
  if (viewer.support) return <ChatApp meId="snaglist-support" readOnly />;
  const meId = Object.values(people).find((p) => p.name === viewer.name)?.id ?? "u-naledi";
  return <ChatApp meId={meId} />;
}

export default function Page() {
  return (
    <div className="mx-auto max-w-[1600px]">
      <Suspense fallback={<div className="paper-edge h-[calc(100dvh-11.75rem)] min-h-[560px] bg-paper lg:h-[calc(100dvh-9.5rem)]" aria-busy="true" />}>
        <ChatForViewer />
      </Suspense>
    </div>
  );
}
