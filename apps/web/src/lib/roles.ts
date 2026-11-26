/**
 * Workspace roles, highest first: Super Admin → Admin → User.
 * A job title ("Developer", "Field technician") is a separate label on the
 * membership, not a role. Mirrors the `member_role` enum in Postgres.
 */
export type Role = "super_admin" | "admin" | "user";

export const roleLabels: Record<Role, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  user: "User",
};
