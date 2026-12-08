/*
 * Feature switches per workspace (2026-12-08): whole areas a workspace
 * doesn't use are switched off in Settings → Workspace → Features. Off
 * only hides (the sidebar, the pages, the desks on Log a ticket); nothing
 * is deleted and row-level security still decides what anyone reads.
 * Saved in workspace_settings.settings.modules by save_workspace_settings().
 * Exact copy on the phone (apps/mobile/src/lib/modules.ts): keep them identical.
 */

export type ModuleKey = "field" | "dev" | "sales" | "operations";
export type Modules = Record<ModuleKey, boolean>;

/** A missing switch means on (Operations too since it was built, 2026-12-08). */
export const DEFAULT_MODULES: Modules = { field: true, dev: true, sales: true, operations: true };

export const MODULE_INFO: { key: ModuleKey; label: string; blurb: string }[] = [
  { key: "field", label: "Field work", blurb: "The field desk, technicians, trips and mileage." },
  { key: "dev", label: "Dev desk", blurb: "The dev board, developers and bug tickets." },
  { key: "sales", label: "Sales", blurb: "The deal pipeline, revenue and renewals." },
  { key: "operations", label: "Operations", blurb: "Suppliers, deliveries and stock." },
];

/** The switches from workspace_settings.settings (anything unknown is ignored). */
export function modulesFrom(settings: unknown): Modules {
  const raw = settings && typeof settings === "object" ? (settings as Record<string, unknown>).modules : undefined;
  const m = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pick = (k: ModuleKey) => (typeof m[k] === "boolean" ? (m[k] as boolean) : DEFAULT_MODULES[k]);
  return { field: pick("field"), dev: pick("dev"), sales: pick("sales"), operations: pick("operations") };
}

/** Which desk belongs to which switch (Support is always on). */
export function deskOn(desk: string, modules: Modules) {
  if (desk === "field") return modules.field;
  if (desk === "dev") return modules.dev;
  return true;
}
