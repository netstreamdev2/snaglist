/**
 * Roles. Inside a workspace there are two: Admin and User (mirrors the
 * `member_role` check in Postgres). Above every workspace sits the platform
 * super admin, granted only in the database (`platform_admins`). Being a
 * platform super admin gives no extra power inside any workspace: that
 * needs membership, or a support grant from the workspace's admins.
 * A job title ("Developer", "Field technician") is a label, never access.
 */
export type Role = "admin" | "user";

export const roleLabels: Record<Role, string> = {
  admin: "Admin",
  user: "User",
};

export const roleBlurbs: Record<Role, string> = {
  admin: "Invites people, sets roles and titles, sees Administration and Management.",
  user: "Works their tickets and jobs. No Administration or Management.",
};

export const PLATFORM_LABEL = "Platform super admin";

/** Areas of the app that need more than a User. */
export type Area = "administration" | "management" | "platform";

type Who = { role: Role; isPlatformAdmin: boolean; workspace: unknown };

export function canOpen(area: Area, who: Who) {
  if (area === "platform") return who.isPlatformAdmin;
  return Boolean(who.workspace) && who.role === "admin";
}

/** Workspace pages need a workspace. */
export const inWorkspace = (who: Who) => Boolean(who.workspace);
