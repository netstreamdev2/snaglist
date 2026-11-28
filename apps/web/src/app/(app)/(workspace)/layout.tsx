import { redirect } from "next/navigation";
import { IconShield } from "@/components/icons";
import { LiveDataProvider } from "@/components/live/live-data";
import { TicketAnnouncer } from "@/components/shell/ticket-announcer";
import { loadLiveData } from "@/lib/live-data";
import { getViewer } from "@/lib/viewer";

// Membership is checked before anything inside a workspace renders.
export const instant = false;

/**
 * Everything inside a workspace (overview, tickets, chat, clients, people,
 * Management, Administration) needs membership of that workspace.
 * Platform super admins are not members: they get Organisations, and they
 * see inside a workspace only through a support grant (a support session, read only).
 */
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer.workspace) {
    // Support access that has just closed goes back to Organisations with a note.
    if (viewer.isPlatformAdmin) redirect(viewer.supportEnded ? `/platform?ended=${viewer.supportEnded}` : "/platform");
    return (
      <div className="mx-auto grid min-h-[60dvh] max-w-lg place-items-center text-center">
        <div>
          <span className="mx-auto grid size-14 place-items-center bg-forest-50 text-forest-700">
            <IconShield size={26} />
          </span>
          <h1 className="mt-5 font-display text-[30px] leading-tight text-ink">You&rsquo;re not in a workspace yet</h1>
          <p className="mt-2 text-[15px] text-ink-2">Ask your company&rsquo;s Snaglist admin to invite you. You&rsquo;ll get in as soon as they do.</p>
        </div>
      </div>
    );
  }
  // Real tickets and people for every workspace page, kept live (see LiveDataProvider).
  const data = await loadLiveData(viewer.workspace.id, viewer.id);
  return (
    <LiveDataProvider data={data} orgId={viewer.workspace.id}>
      {children}
      <TicketAnnouncer orgId={viewer.workspace.id} me={viewer.id} isAdmin={viewer.role === "admin" && !viewer.support} />
    </LiveDataProvider>
  );
}
