import { redirect } from "next/navigation";
import { canOpen, type Area } from "@/lib/roles";
import { getViewer, type Viewer } from "@/lib/viewer";
import type { ModuleKey } from "@/lib/modules";

/**
 * Server-side gates. Call at the top of a page or Server Action that needs
 * more than a User. The sidebar hides these areas too, but hiding isn't
 * security: this check (and row-level security under it) is.
 */
export async function requireArea(area: Area): Promise<Viewer> {
  const viewer = await getViewer();
  if (!canOpen(area, viewer)) redirect(`/dashboard?denied=${area}`);
  return viewer;
}

/** For Server Actions: returns the viewer, or an error to send back instead of redirecting. */
export async function checkArea(area: Area): Promise<{ viewer: Viewer } | { error: string }> {
  const viewer = await getViewer();
  if (!canOpen(area, viewer)) return { error: "You don't have access to do that." };
  // Support sessions are read only: no change to a workspace goes through, whatever the role looks like.
  if (viewer.support && area !== "platform") return { error: "Support view is read only. Only this workspace's own admins can make changes." };
  return { viewer };
}

/**
 * Pages of an area the workspace has switched off (Settings → Features)
 * send people to the Overview with a note. Not security: row-level
 * security still decides what anyone reads.
 */
export async function requireModule(module: ModuleKey): Promise<Viewer> {
  const viewer = await getViewer();
  if (viewer.workspace && !viewer.modules[module]) redirect(`/dashboard?off=${module}`);
  return viewer;
}
