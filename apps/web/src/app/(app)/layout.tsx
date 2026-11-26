import { MobileShell } from "@/components/shell/mobile-shell";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grain min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 bg-forest-700 px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="lg:pl-[272px]">
        <MobileShell />
        <Topbar />
        <main id="main" className="px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          {children}
        </main>
      </div>
    </div>
  );
}
