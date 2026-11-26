import { EntryCurtain } from "@/components/shell/entry-curtain";
import { MobileShell } from "@/components/shell/mobile-shell";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { getViewer } from "@/lib/viewer";

// The shell shows who's signed in, so it waits for the session on the server.
// Next step for instant navigation: stream the viewer in behind <Suspense>
// (see node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md).
export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  return (
    <div className="grain min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 bg-forest-700 px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <EntryCurtain />
      <Sidebar viewer={viewer} />
      <div className="lg:pl-[272px]">
        <MobileShell viewer={viewer} />
        <Topbar />
        <main id="main" className="px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          {children}
        </main>
      </div>
    </div>
  );
}
