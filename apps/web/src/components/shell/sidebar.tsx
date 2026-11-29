"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { cn } from "@/lib/cn";
import { tenant } from "@/lib/mock-data";
import { PLATFORM_LABEL, canOpen, pertains, roleLabels } from "@/lib/roles";
import type { Viewer } from "@/lib/viewer";
import { Logo } from "@/components/brand/logo";
import { IconChevronsUpDown, IconLogout } from "@/components/icons";
import { navGroups } from "./nav";

/** The sidebar body, shared by the desktop rail and the mobile drawer. */
export function SidebarContent({ viewer, onNavigate }: { viewer: Viewer; onNavigate?: () => void }) {
  const pathname = usePathname();
  // Platform super admins sit above every workspace.
  const workspace = viewer.workspace ?? (viewer.isPlatformAdmin ? { name: "Snaglist platform", slug: "platform", plan: "All workspaces" } : { name: tenant.name, slug: tenant.subdomain, plan: tenant.plan });
  const plan = workspace.plan.charAt(0).toUpperCase() + workspace.plan.slice(1);
  const roleLine = viewer.isPlatformAdmin
    ? PLATFORM_LABEL
    : [viewer.title, viewer.role !== "user" ? roleLabels[viewer.role] : null].filter(Boolean).join(" · ") || roleLabels[viewer.role];
  // Only what this person may open. The pages check again on the server.
  const groups = navGroups
    // No workspace (a platform super admin): nothing but the platform itself.
    .filter((g) => viewer.workspace || g.label === "Platform")
    .map((g) => ({
      ...g,
      // Support sees chat only if the grant includes it.
      items: g.items.filter((item) => (!item.access || canOpen(item.access, viewer)) && (!item.pertains || pertains(item.pertains, viewer)) && !(item.href === "/chat" && viewer.support && !viewer.support.includeChat)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="grain-dark relative flex h-full flex-col overflow-hidden bg-forest-900 text-on-dark">

      <div className="flex h-16 shrink-0 items-center px-6">
        <Link href="/dashboard" onClick={onNavigate} aria-label="Snaglist overview">
          <Logo className="h-7 w-auto text-on-dark" />
        </Link>
      </div>

      {/* Workspace (tenant) switcher */}
      <div className="px-4 pb-3">
        <button
          type="button"
          className="flex w-full items-center gap-3 border border-on-dark/12 bg-on-dark/[0.05] p-2 text-left transition hover:border-on-dark/25 hover:bg-on-dark/[0.08]"
        >
          <span className="grid size-9 place-items-center bg-sand-400 font-display text-[15px] font-semibold text-forest-950">
            {workspace.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13.5px] font-semibold text-paper">{workspace.name}</span>
            <span className="block text-[11.5px] text-on-dark-3">{viewer.support ? "Support view · read only" : workspace.slug === "platform" ? "Every workspace" : `${plan} workspace`}</span>
          </span>
          <IconChevronsUpDown size={16} className="text-on-dark-3" />
        </button>
      </div>

      <nav aria-label="Main" className="scroll-dark flex-1 space-y-5 overflow-y-auto px-3 py-3">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="eyebrow px-3 pb-1.5 text-on-dark-3">{group.label}</p>
            <ul className="space-y-px">
              {group.items.map(({ href, label, icon: Icon, count }) => {
                const active = pathname === href;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex h-10 items-center gap-3 px-3 text-[14px] font-medium transition-colors",
                        active ? "bg-paper text-forest-900" : "text-on-dark-2 hover:bg-on-dark/[0.06] hover:text-paper",
                      )}
                    >
                      <Icon size={19} className={cn(active ? "text-forest-700" : "text-on-dark-3 group-hover:text-sand-400")} />
                      <span className="flex-1">{label}</span>
                      {count !== undefined && (
                        <span className={cn("code-tag px-1.5 py-0.5 text-[10px]", active ? "bg-forest-100 text-forest-800" : "text-on-dark-3")}>
                          {count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-on-dark/10 p-3">
        <div className="flex items-center gap-3 p-2">
          <span className="grid size-9 shrink-0 place-items-center bg-forest-100 text-[13px] font-semibold text-forest-800">{viewer.initials}</span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13.5px] font-semibold text-paper">{viewer.name}</span>
            <span className="block truncate text-[11.5px] text-on-dark-3">{roleLine}</span>
          </span>
          <form action={signOut}>
            <button
              type="submit"
              aria-label="Sign out"
              title="Sign out"
              className="grid size-9 place-items-center text-on-dark-3 transition hover:bg-on-dark/[0.07] hover:text-paper"
            >
              <IconLogout size={18} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ viewer }: { viewer: Viewer }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[272px] lg:block">
      <SidebarContent viewer={viewer} />
    </aside>
  );
}
