import { allow, personFromBearer } from "@/lib/server/bearer";

/*
 * POST /api/tickets/link  { ticket }  (Bearer = the phone's Supabase sign-in)
 *
 * Makes a customer link from the phone and returns its full address, built
 * here so the public URL is decided in one place (APP_URL, else this
 * server's own address). Runs create_ticket_link as the person, so the
 * database decides who may share (the ticket's people, whoever logged it,
 * an admin). The raw token only passes through; only its hash is stored.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const person = await personFromBearer(request);
  if (!person) return Response.json({ ok: false, error: "Sign in again." }, { status: 401 });
  if (!allow(`ticket-link:${person.userId}`, 10)) return Response.json({ ok: false, error: "Too many links at once. Try again in a minute." }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "That request wasn't readable." }, { status: 400 });
  }
  const ticket = typeof body.ticket === "string" && UUID.test(body.ticket) ? body.ticket : null;
  if (!ticket) return Response.json({ ok: false, error: "That ticket wasn't found." }, { status: 400 });

  const { data, error } = await person.supabase.rpc("create_ticket_link", { _ticket: ticket });
  if (error || typeof data !== "string") {
    const said = error?.message && /^(Only|This)/.test(error.message) ? error.message : "Couldn't make a link.";
    return Response.json({ ok: false, error: said }, { status: error?.code === "42501" ? 403 : 400 });
  }
  const base = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/+$/, "");
  return Response.json({ ok: true, url: `${base}/t/${data}` }, { headers: { "Cache-Control": "no-store" } });
}
