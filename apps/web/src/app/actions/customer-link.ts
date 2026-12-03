"use server";

import { createClient as createAnon } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { allow } from "@/lib/server/bearer";
import { createClient } from "@/lib/supabase/server";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";
import { getViewer } from "@/lib/viewer";

/*
 * Customer links (migration 20261203120000_customer_links.sql). Staff make,
 * stop and answer as themselves, so the database decides who may (the
 * ticket's people, whoever logged it, or an admin). Support sessions are
 * read only. The customer's own reply goes through public_ticket_reply,
 * which checks the token; here we only add a per-visitor limit.
 */

export type LinkResult = { ok: true; url: string } | { ok: false; error: string };
export type PlainResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{30,60}$/;
const said = (m: string | undefined, fallback: string) => (m && /^(Only|This|Add|Write|That)/.test(m) ? m : fallback);

/** Where links point: APP_URL in production, else the address this request came in on. */
async function base() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

async function staff() {
  const viewer = await getViewer();
  if (!viewer.workspace) return { error: "Open your workspace first." } as const;
  if (viewer.support) return { error: "Support view is read only." } as const;
  return { viewer } as const;
}

/** A new private link for the customer (any earlier one stops working). The link is shown once. */
export async function createCustomerLink(ticketId: unknown): Promise<LinkResult> {
  const who = await staff();
  if ("error" in who) return { ok: false, error: who.error! };
  if (typeof ticketId !== "string" || !UUID.test(ticketId)) return { ok: false, error: "That ticket wasn't found." };
  if (!allow(`ticket-link:${who.viewer.id}`, 10)) return { ok: false, error: "Too many links at once. Try again in a minute." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_ticket_link", { _ticket: ticketId });
  if (error || typeof data !== "string") return { ok: false, error: said(error?.message, "Couldn't make a link.") };
  return { ok: true, url: `${await base()}/t/${data}` };
}

export async function revokeCustomerLink(ticketId: unknown): Promise<PlainResult> {
  const who = await staff();
  if ("error" in who) return { ok: false, error: who.error! };
  if (typeof ticketId !== "string" || !UUID.test(ticketId)) return { ok: false, error: "That ticket wasn't found." };
  const { error } = await (await createClient()).rpc("revoke_ticket_link", { _ticket: ticketId });
  return error ? { ok: false, error: said(error.message, "Couldn't stop the link.") } : { ok: true };
}

/** Write to the customer, in the thread their link shows. */
export async function replyToCustomer(ticketId: unknown, body: unknown): Promise<PlainResult> {
  const who = await staff();
  if ("error" in who) return { ok: false, error: who.error! };
  if (typeof ticketId !== "string" || !UUID.test(ticketId)) return { ok: false, error: "That ticket wasn't found." };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text || text.length > 2000) return { ok: false, error: "Write a message (up to 2 000 characters)." };
  const supabase = await createClient();
  const { data: t } = await supabase.from("tickets").select("org_id").eq("id", ticketId).maybeSingle();
  if (!t) return { ok: false, error: "That ticket wasn't found." };
  // name is filled in by the database (your first name).
  const { error } = await supabase.from("ticket_messages").insert({ org_id: t.org_id, ticket_id: ticketId, name: "-", body: text });
  return error ? { ok: false, error: error.code === "42501" ? "Only the people on this ticket, whoever logged it, or an admin can write to the customer." : "Couldn't send it." } : { ok: true };
}

/** The customer, from their link page. No account: the token is the key. */
export async function replyAsCustomer(token: unknown, name: unknown, body: unknown): Promise<PlainResult> {
  if (typeof token !== "string" || !TOKEN.test(token)) return { ok: false, error: "This link has ended." };
  const who = typeof name === "string" ? name.trim().slice(0, 80) : "";
  const text = typeof body === "string" ? body.trim() : "";
  if (!who) return { ok: false, error: "Add your name." };
  if (!text || text.length > 2000) return { ok: false, error: "Write a message (up to 2 000 characters)." };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "local";
  if (!allow(`customer-reply:${ip}`, 6)) return { ok: false, error: "That's a lot of messages: please wait a minute." };
  const anon = createAnon(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await anon.rpc("public_ticket_reply", { _token: token, _name: who, _body: text });
  return error ? { ok: false, error: said(error.message, "Couldn't send it. Please try again, or phone us.") } : { ok: true };
}
