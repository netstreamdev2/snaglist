import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * The Operations area's data (2026-12-08): suppliers, deliveries and stock.
 * Exact copy on the console and the phone (apps/web/src/lib and
 * apps/mobile/src/lib): keep them identical. Everyone in the workspace
 * reads; Operations and Admins write; anyone records stock used on a job.
 * Row-level security and the triggers decide (migration
 * 20261208160000_operations_area.sql); these read and write as the person.
 */

export type SupplierKind = "supplier" | "isp" | "vendor" | "courier" | "contractor" | "other";
export const SUPPLIER_KINDS: { key: SupplierKind; label: string }[] = [
  { key: "supplier", label: "Supplier" },
  { key: "isp", label: "Internet provider" },
  { key: "vendor", label: "Vendor" },
  { key: "courier", label: "Courier" },
  { key: "contractor", label: "Contractor" },
  { key: "other", label: "Other" },
];

export type Supplier = { id: string; name: string; kind: SupplierKind; contactName: string | null; phone: string | null; email: string | null; accountRef: string | null; notes: string | null };
export type SupplierInput = Omit<Supplier, "id">;

export type DeliveryStatus = "ordered" | "on_the_way" | "delivered" | "cancelled";
export const DELIVERY_STATUS: Record<DeliveryStatus, { label: string; hue: string }> = {
  ordered: { label: "Ordered", hue: "#5e6a64" },
  on_the_way: { label: "On the way", hue: "#2563a8" },
  delivered: { label: "Delivered", hue: "#1f7a4d" },
  cancelled: { label: "Cancelled", hue: "#9a3b2f" },
};

export type Delivery = {
  id: string;
  supplierId: string | null;
  what: string;
  reference: string | null;
  status: DeliveryStatus;
  clientId: string | null;
  siteId: string | null;
  ticketId: string | null;
  expectedOn: string | null;
  stockItemId: string | null;
  quantity: number | null;
  notes: string | null;
  orderedAtMs: number;
  shippedAtMs: number | null;
  deliveredAtMs: number | null;
  receivedBy: string | null;
};
export type DeliveryInput = Pick<Delivery, "supplierId" | "what" | "reference" | "clientId" | "siteId" | "ticketId" | "expectedOn" | "stockItemId" | "quantity" | "notes">;

export type StockItem = { id: string; name: string; sku: string | null; unit: string; onHand: number; reorderAt: number | null; location: string | null; supplierId: string | null; notes: string | null };
export type StockInput = Omit<StockItem, "id" | "onHand">;
export type StockMove = { id: number; itemId: string; delta: number; reason: "received" | "used" | "adjusted"; note: string | null; ticketId: string | null; deliveryId: string | null; byUser: string | null; atMs: number };

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const ms = (v: unknown) => (typeof v === "string" && v ? Date.parse(v) : null);

const SUPPLIER_COLS = "id, name, kind, contact_name, phone, email, account_ref, notes";
const DELIVERY_COLS = "id, supplier_id, what, reference, status, client_id, site_id, ticket_id, expected_on, stock_item_id, quantity, notes, ordered_at, shipped_at, delivered_at, received_by";
const STOCK_COLS = "id, name, sku, unit, on_hand, reorder_at, location, supplier_id, notes";

export const supplierFromRow = (r: Record<string, unknown>): Supplier => ({
  id: String(r.id),
  name: String(r.name ?? ""),
  kind: (SUPPLIER_KINDS.some((k) => k.key === r.kind) ? r.kind : "other") as SupplierKind,
  contactName: str(r.contact_name),
  phone: str(r.phone),
  email: str(r.email),
  accountRef: str(r.account_ref),
  notes: str(r.notes),
});
export const deliveryFromRow = (r: Record<string, unknown>): Delivery => ({
  id: String(r.id),
  supplierId: str(r.supplier_id),
  what: String(r.what ?? ""),
  reference: str(r.reference),
  status: (r.status as DeliveryStatus) in DELIVERY_STATUS ? (r.status as DeliveryStatus) : "ordered",
  clientId: str(r.client_id),
  siteId: str(r.site_id),
  ticketId: str(r.ticket_id),
  expectedOn: str(r.expected_on),
  stockItemId: str(r.stock_item_id),
  quantity: num(r.quantity),
  notes: str(r.notes),
  orderedAtMs: ms(r.ordered_at) ?? 0,
  shippedAtMs: ms(r.shipped_at),
  deliveredAtMs: ms(r.delivered_at),
  receivedBy: str(r.received_by),
});
export const stockFromRow = (r: Record<string, unknown>): StockItem => ({
  id: String(r.id),
  name: String(r.name ?? ""),
  sku: str(r.sku),
  unit: String(r.unit ?? "each"),
  onHand: Number(r.on_hand ?? 0),
  reorderAt: num(r.reorder_at),
  location: str(r.location),
  supplierId: str(r.supplier_id),
  notes: str(r.notes),
});

const said = (e: { message?: string; code?: string } | null) => {
  if (!e) return null;
  if (e.code === "23505") return "There's already one with that name.";
  if (e.code === "42501") return "Only Operations and admins can change that.";
  return e.message && !/violates|permission denied|row-level|column|syntax/i.test(e.message) ? e.message : "That didn't save. Try again.";
};

export type OpsData = { suppliers: Supplier[]; deliveries: Delivery[]; stock: StockItem[] };

/** Suppliers and stock still in use, and deliveries that are open or closed in the last 60 days. */
export async function loadOps(sb: SupabaseClient, orgId: string): Promise<OpsData> {
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const [s, d, k] = await Promise.all([
    sb.from("suppliers").select(SUPPLIER_COLS).eq("org_id", orgId).is("archived_at", null).order("name"),
    sb.from("deliveries").select(DELIVERY_COLS).eq("org_id", orgId).or(`status.in.(ordered,on_the_way),updated_at.gte.${since}`).order("ordered_at", { ascending: false }).limit(500),
    sb.from("stock_items").select(STOCK_COLS).eq("org_id", orgId).is("archived_at", null).order("name"),
  ]);
  return {
    suppliers: ((s.data ?? []) as Record<string, unknown>[]).map(supplierFromRow),
    deliveries: ((d.data ?? []) as Record<string, unknown>[]).map(deliveryFromRow),
    stock: ((k.data ?? []) as Record<string, unknown>[]).map(stockFromRow),
  };
}

export async function saveSupplier(sb: SupabaseClient, orgId: string, input: SupplierInput, id?: string): Promise<string | null> {
  if (input.name.trim().length < 2) return "Give the supplier a name.";
  const row = { name: input.name.trim().slice(0, 120), kind: input.kind, contact_name: input.contactName?.trim() || null, phone: input.phone?.trim() || null, email: input.email?.trim() || null, account_ref: input.accountRef?.trim() || null, notes: input.notes?.trim() || null };
  const { error } = id ? await sb.from("suppliers").update(row).eq("id", id) : await sb.from("suppliers").insert({ org_id: orgId, ...row });
  return said(error);
}
export async function archiveSupplier(sb: SupabaseClient, id: string): Promise<string | null> {
  const { error } = await sb.from("suppliers").update({ archived_at: new Date().toISOString() }).eq("id", id);
  return said(error);
}

export async function saveDelivery(sb: SupabaseClient, orgId: string, input: DeliveryInput, id?: string): Promise<string | null> {
  if (input.what.trim().length < 2) return "Say what's being delivered.";
  if ((input.stockItemId === null) !== (input.quantity === null)) return "Give the stock item and how many together.";
  const row = { supplier_id: input.supplierId, what: input.what.trim().slice(0, 300), reference: input.reference?.trim() || null, client_id: input.clientId, site_id: input.siteId, ticket_id: input.ticketId, expected_on: input.expectedOn, stock_item_id: input.stockItemId, quantity: input.quantity, notes: input.notes?.trim() || null };
  const { error } = id ? await sb.from("deliveries").update(row).eq("id", id) : await sb.from("deliveries").insert({ org_id: orgId, ...row });
  return said(error);
}
/** On the way, delivered (who received it), cancelled, or back to ordered. */
export async function moveDelivery(sb: SupabaseClient, id: string, status: DeliveryStatus, receivedBy?: string): Promise<string | null> {
  if (status === "delivered" && !receivedBy?.trim()) return "Say who received it.";
  const { error } = await sb.from("deliveries").update(status === "delivered" ? { status, received_by: receivedBy!.trim().slice(0, 120) } : { status }).eq("id", id);
  return said(error);
}

export async function saveStockItem(sb: SupabaseClient, orgId: string, input: StockInput, id?: string): Promise<string | null> {
  if (input.name.trim().length < 2) return "Give it a name.";
  const row = { name: input.name.trim().slice(0, 160), sku: input.sku?.trim() || null, unit: input.unit.trim().slice(0, 20) || "each", reorder_at: input.reorderAt, location: input.location?.trim() || null, supplier_id: input.supplierId, notes: input.notes?.trim() || null };
  const { error } = id ? await sb.from("stock_items").update(row).eq("id", id) : await sb.from("stock_items").insert({ org_id: orgId, ...row });
  return said(error);
}
export async function archiveStockItem(sb: SupabaseClient, id: string): Promise<string | null> {
  const { error } = await sb.from("stock_items").update({ archived_at: new Date().toISOString() }).eq("id", id);
  return said(error);
}
/** Received (+), used (−, on a ticket if given) or an adjustment (±, with why). */
export async function moveStock(sb: SupabaseClient, orgId: string, itemId: string, reason: StockMove["reason"], amount: number, note?: string, ticketId?: string | null): Promise<string | null> {
  if (!Number.isFinite(amount) || amount === 0) return "How many?";
  const delta = reason === "used" ? -Math.abs(amount) : reason === "received" ? Math.abs(amount) : amount;
  if (reason === "adjusted" && !note?.trim()) return "Say why it's being adjusted.";
  const { error } = await sb.from("stock_moves").insert({ org_id: orgId, item_id: itemId, delta, reason, note: note?.trim() || null, ticket_id: ticketId ?? null });
  return said(error);
}

export async function loadStockMoves(sb: SupabaseClient, itemId: string): Promise<StockMove[]> {
  const { data } = await sb.from("stock_moves").select("id, item_id, delta, reason, note, ticket_id, delivery_id, by_user, at").eq("item_id", itemId).order("at", { ascending: false }).limit(50);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ id: Number(r.id), itemId: String(r.item_id), delta: Number(r.delta), reason: r.reason as StockMove["reason"], note: str(r.note), ticketId: str(r.ticket_id), deliveryId: str(r.delivery_id), byUser: str(r.by_user), atMs: ms(r.at) ?? 0 }));
}

/** "3 routers", "1.5 m", "12 each" */
export const amount = (n: number, unit: string) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(/0$/, "")}${unit === "each" ? "" : ` ${unit}`}`;
export const lowStock = (i: StockItem) => i.reorderAt !== null && i.onHand <= i.reorderAt;
/** "Expected tomorrow", "2 days late"… from a yyyy-mm-dd date against today (local). */
export function expectedWords(expectedOn: string | null, nowMs: number): { text: string; late: boolean } | null {
  if (!expectedOn) return null;
  const [y, m, d] = expectedOn.split("-").map(Number);
  const due = new Date(y!, (m ?? 1) - 1, d ?? 1).getTime();
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due - today.getTime()) / 86_400_000);
  if (days < 0) return { text: days === -1 ? "1 day late" : `${-days} days late`, late: true };
  if (days === 0) return { text: "Expected today", late: false };
  if (days === 1) return { text: "Expected tomorrow", late: false };
  return { text: `Expected in ${days} days`, late: false };
}
