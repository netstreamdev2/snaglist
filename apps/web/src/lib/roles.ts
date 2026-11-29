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

/*
 * What pertains to someone, by job title: the sidebar shows desks and
 * pages that fit the person's work, so a developer isn't shown trips and
 * mileage. Admins, management titles, Snaglist support and people with no
 * title see everything. This only tidies the menu: every page and the
 * database still decide access on their own.
 */
export type Relevance = "support" | "field" | "dev" | "drivers";
const FITS: Record<Relevance, RegExp> = {
  support: /support|service desk|help ?desk|call cent|operations/i,
  field: /technician|field/i,
  dev: /develop|programmer|software/i,
  drivers: /technician|field/i,
};
export function pertains(rel: Relevance, who: { role: Role; title: string | null; management?: boolean; support?: unknown }) {
  if (who.role === "admin" || who.management || who.support || !who.title) return true;
  return FITS[rel].test(who.title);
}
