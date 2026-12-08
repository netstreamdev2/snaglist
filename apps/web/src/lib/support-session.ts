/**
 * Support sessions: a platform super admin "enters" a workspace that has
 * granted support access and sees it as that workspace's admins do,
 * read only. The cookie only names the workspace. Whether it opens
 * anything is decided on every request by the database (a live grant),
 * never by the cookie.
 * Plain module: used by the proxy, Server Components and Server Actions.
 */

export const SUPPORT_COOKIE = "snaglist-support";
/** The last page logged in this session, so refreshes of the same page aren't logged twice. */
export const SUPPORT_SEEN_COOKIE = "snaglist-support-seen";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,40}$/;

export const supportCookieValue = (orgId: string, slug: string) => `${orgId}:${slug}`;

export function parseSupportCookie(value: string | undefined): { orgId: string; slug: string } | null {
  if (!value) return null;
  const [orgId, slug] = value.split(":");
  return orgId && slug && UUID.test(orgId) && SLUG.test(slug) ? { orgId, slug } : null;
}

/** Workspace pages by path, as they're named in the audit log. Anything else isn't logged. */
const PAGE_NAMES: Record<string, string> = {
  "/dashboard": "Overview",
  "/tickets": "All tickets",
  "/tasks": "Tasks",
  "/chat": "Chat",
  "/support": "Support desk",
  "/field": "Field jobs",
  "/dev": "Dev board",
  "/clients": "Clients",
  "/sites": "Sites & assets",
  "/people": "Everyone",
  "/people/management": "Management & Admins",
  "/technicians": "Technicians",
  "/developers": "Developers",
  "/management": "Management",
  "/administration": "Administration",
  "/reports": "Reports",
  "/settings": "Settings",
};

export const supportPageName = (pathname: string): string | null => PAGE_NAMES[pathname.replace(/\/+$/, "") || "/"] ?? null;
