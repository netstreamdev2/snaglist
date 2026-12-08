import { redirect } from "next/navigation";
import { IconShield } from "@/components/icons";
import { LiveDataProvider } from "@/components/live/live-data";
import { TicketAnnouncer } from "@/components/shell/ticket-announcer";
import { loadLiveData } from "@/lib/live-data";
import { getViewer, type Viewer } from "@/lib/viewer";
import { Suspense } from "react";
import { SnagAiHost } from "@/components/ai/snag-ai";
import { SectionTabs } from "@/components/shell/section-tabs";

// Membership is checked before anything inside a workspace renders.
export const instant = false;

/**
 * Everything inside a workspace (overview, tickets, chat, clients, people,
 * Management, Administration) needs membership of that workspace.
 * Platform super admins are not members: they get Organisations, and they
 * see inside a workspace only through a support grant (a support session, read only).
 */
/** How Snag AI greets this person, what it says it can see, and what to offer to ask first. */
function snagFor(viewer: Viewer) {
  const first = viewer.name.split(" ")[0] ?? viewer.name;
  const title = viewer.title ?? "";
  const drives = /technician|field/i.test(title);
  if (viewer.role === "admin")
    return {
      first,
      scope: "Admin · sees the whole workspace",
      suggestions: ["What's breaching right now?", "How did we do this month?", "Which clients need attention?", "Who's busiest on the team?"],
    };
  const desks = [/support|service desk|help ?desk|operations/i.test(title) && "Support", drives && "Field", /develop|programmer|software/i.test(title) && "Dev"].filter(Boolean).join(" & ");
  return {
    first,
    scope: `${title || "User"} · sees your tickets${desks ? ` and the ${desks} desk` : ""}`,
    suggestions: ["What's on my plate?", "What's breaching on my desk?", "My follow-ups", drives ? "How many km have I done this month?" : "What did I close this week?"],
  };
}

/**
 * `modal`: the ticket stage when it's opened over a page (an intercepted
 * /tickets/new, see @modal); empty otherwise. Inside the live data, so the
 * stage knows the workspace's tickets and people.
 */
export default async function WorkspaceLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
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
  const data = await loadLiveData(viewer.workspace.id, viewer.id, viewer.role === "admin" && !viewer.support);
  return (
    <LiveDataProvider data={data} orgId={viewer.workspace.id} viewer={{ id: viewer.id, isAdmin: viewer.role === "admin" && !viewer.support, readOnly: Boolean(viewer.support) }}>
      <SectionTabs viewer={viewer} />
      {children}
      {modal}
      <TicketAnnouncer orgId={viewer.workspace.id} me={viewer.id} isAdmin={viewer.role === "admin" && !viewer.support} />
      {/* Snag AI: everyone in the workspace, never in a support session. */}
      {!viewer.support && (
        <Suspense fallback={null}>
          <SnagAiHost who={snagFor(viewer)} />
        </Suspense>
      )}
    </LiveDataProvider>
  );
}
