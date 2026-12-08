import { EntryCurtain } from "@/components/shell/entry-curtain";
import { KitRoster } from "@/components/shell/kit-roster";
import { LookScope } from "@/components/shell/look-scope";
import { MobileShell } from "@/components/shell/mobile-shell";
import { Sidebar } from "@/components/shell/sidebar";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { PreferencesApplier } from "@/components/shell/preferences-applier";
import { SupportBanner } from "@/components/shell/support-banner";
import { SupportSessionBar } from "@/components/shell/support-session-bar";
import { SupportRequestBanner } from "@/components/shell/support-request-banner";
import { AlertsProvider } from "@/components/shell/notification-bell";
import { Topbar } from "@/components/shell/topbar";
import { liveGrant, loadGrants, loadRequests, openRequest } from "@/lib/support-server";
import { getViewer } from "@/lib/viewer";

// The shell shows who's signed in, so it waits for the session on the server.
// Next step for instant navigation: stream the viewer in behind <Suspense>
// (see node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md).
export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  // Admins see, on every page, when Snaglist support can look inside their workspace, or is asking to.
  // (Not for Snaglist support viewing a workspace: those banners and their buttons are the admins' own.)
  const orgId = viewer.role === "admin" && !viewer.support ? viewer.workspace?.id : undefined;
  const [grants, requests] = orgId ? await Promise.all([loadGrants([orgId], 1), loadRequests([orgId], 1)]) : [{}, {}];
  const support = orgId ? liveGrant(grants[orgId]) : null;
  const asking = orgId && !support ? openRequest(requests[orgId]) : null;
  return (
    <LookScope>
      {/* Everyone's own kit colour, before anything draws a person */}
      <KitRoster kits={viewer.kits} />
      <a
        href="#main"
        className="sr-only z-50 bg-forest-700 px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <EntryCurtain />
      <Sidebar viewer={viewer} />
      <div className="lg:pl-[272px]">
        {/* The bell: people in the workspace only, never a support session */}
        <AlertsProvider who={viewer.workspace && !viewer.support ? { orgId: viewer.workspace.id, me: viewer.id, isAdmin: viewer.role === "admin" } : null}>
          <MobileShell viewer={viewer} />
          <Topbar orgId={viewer.workspace?.id} />
        </AlertsProvider>
        {viewer.support && viewer.workspace && <SupportSessionBar support={viewer.support} orgName={viewer.workspace.name} />}
        {support && orgId && <SupportBanner grant={support} orgId={orgId} />}
        {asking && <SupportRequestBanner request={asking} />}
        {/* Support access changes show up on both sides at once */}
        {(orgId || viewer.isPlatformAdmin) && <LiveRefresh orgId={viewer.isPlatformAdmin ? undefined : orgId} />}
        {viewer.id && !viewer.support && <PreferencesApplier me={viewer.id} />}
        <main id="main" className="px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          {children}
        </main>
      </div>
    </LookScope>
  );
}
