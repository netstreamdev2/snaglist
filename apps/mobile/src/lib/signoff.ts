import { supabase } from "./supabase";

/*
 * Client sign-off on site. The signature is vector path data on a fixed
 * 600 × 220 pad (PAD), stored on the row itself. sign_off_ticket() records
 * it and closes the ticket in one go, as the person (RLS and the ticket
 * guard decide who may).
 */

export const PAD = { w: 600, h: 220 };

export type Signoff = {
  id: string;
  name: string | null;
  signature: string | null;
  rating: number | null;
  comment: string | null;
  noSignature: string | null;
  summary: string | null;
  collectedBy: string | null;
  at: string;
};

const fromRow = (r: Record<string, unknown>): Signoff => ({
  id: r.id as string,
  name: (r.signed_name as string | null) ?? null,
  signature: (r.signature as string | null) ?? null,
  rating: (r.rating as number | null) ?? null,
  comment: (r.comment as string | null) ?? null,
  noSignature: (r.no_signature as string | null) ?? null,
  summary: (r.summary as string | null) ?? null,
  collectedBy: (r.collected_by as string | null) ?? null,
  at: r.signed_at as string,
});

/** The ticket's sign-offs, newest first (a reopened job can be signed again). */
export async function loadSignoffs(ticketId: string): Promise<Signoff[]> {
  const { data } = await supabase.from("ticket_signoffs").select("id, signed_name, signature, rating, comment, no_signature, summary, collected_by, signed_at").eq("ticket_id", ticketId).order("signed_at", { ascending: false });
  return (data ?? []).map(fromRow);
}

export async function contactName(contactId: string | null): Promise<string | null> {
  if (!contactId) return null;
  const { data } = await supabase.from("client_contacts").select("name").eq("id", contactId).maybeSingle();
  return (data?.name as string | undefined) ?? null;
}

/** Sign off and close. Null = done, else what went wrong (in plain words). */
export async function signOff(input: { ticket: string; resolution: string; name?: string; contact?: string | null; signature?: string; rating?: number | null; comment?: string; noSignature?: string }): Promise<string | null> {
  const { error } = await supabase.rpc("sign_off_ticket", {
    _ticket: input.ticket,
    _resolution: input.resolution.trim(),
    _name: input.name?.trim() || null,
    _contact: input.contact ?? null,
    _signature: input.signature || null,
    _rating: input.rating ?? null,
    _comment: input.comment?.trim() || null,
    _no_signature: input.noSignature?.trim() || null,
  });
  if (!error) return null;
  if (/row-level security|permission/i.test(error.message)) return "Only the people on this job (or an admin) can sign it off.";
  if (/signed_or_why/.test(error.message)) return "Ask the client to sign, or say why there's no signature.";
  return error.message.length < 140 ? error.message : "That didn't save. Try again.";
}
