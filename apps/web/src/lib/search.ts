import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * The search in the top bar: tickets, clients, their contacts, sites and
 * equipment. Everything is read once as the signed-in person (row-level
 * security decides) and matched here, so results keep up with typing.
 */
export type FoundKind = "ticket" | "client" | "contact" | "site" | "asset";
export type Found = { id: string; kind: FoundKind; title: string; sub: string; code?: string; closed?: boolean; open: { key: "ticket" | "client" | "site"; value: string; href: string }; hay: string; rank: number };

export const FOUND_LABEL: Record<FoundKind, string> = { ticket: "Tickets", client: "Clients", contact: "Contacts", site: "Sites", asset: "Equipment" };
const ORDER: FoundKind[] = ["ticket", "client", "contact", "site", "asset"];
const SHOW: Record<FoundKind, number> = { ticket: 5, client: 3, contact: 3, site: 3, asset: 3 };

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Everything to search, or null when it couldn't be read. */
export async function loadSearch(sb: SupabaseClient, orgId: string): Promise<Found[] | null> {
  const [tickets, clients, contacts, sites, assets] = await Promise.all([
    sb.from("tickets").select("id, number, title, details, client, site, category, status").eq("org_id", orgId).order("number", { ascending: false }).limit(1000),
    sb.from("clients").select("id, name, industry, phone, email").eq("org_id", orgId).is("archived_at", null).limit(1000),
    sb.from("client_contacts").select("id, client_id, name, role, phone, email").eq("org_id", orgId).is("archived_at", null).limit(1000),
    sb.from("client_sites").select("id, client_id, name, address, suburb").eq("org_id", orgId).is("archived_at", null).limit(1000),
    sb.from("site_assets").select("id, site_id, name, make_model, serial").eq("org_id", orgId).is("archived_at", null).limit(1000),
  ]);
  if (tickets.error || clients.error || contacts.error || sites.error || assets.error) return null;

  const clientName = new Map(clients.data.map((c) => [c.id as string, c.name as string]));
  const site = new Map(sites.data.filter((s) => clientName.has(s.client_id)).map((s) => [s.id as string, s]));
  const hay = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" ").toLowerCase();
  const toClient = (id: string) => ({ key: "client" as const, value: id, href: `/clients?client=${id}` });
  const toSite = (id: string) => ({ key: "site" as const, value: id, href: `/sites?site=${id}` });

  return [
    ...tickets.data.map((t): Found => {
      const code = `SNG-${t.number}`;
      const closed = t.status === "done";
      return { id: t.id, kind: "ticket", title: t.title, code, sub: join(t.client, t.site) || "No client", closed, open: { key: "ticket", value: code, href: `/tickets?ticket=${code}` }, hay: hay(code, t.title, t.client, t.site, t.category, t.details), rank: closed ? 1 : 0 };
    }),
    ...clients.data.map((c): Found => ({ id: c.id, kind: "client", title: c.name, sub: join(c.industry, c.phone) || "Client", open: toClient(c.id), hay: hay(c.name, c.industry, c.phone, c.email), rank: 0 })),
    // People and places of an archived client go with it.
    ...contacts.data.filter((c) => clientName.has(c.client_id)).map((c): Found => ({ id: c.id, kind: "contact", title: c.name, sub: join(clientName.get(c.client_id), c.role, c.phone), open: toClient(c.client_id), hay: hay(c.name, c.role, c.phone, c.email, clientName.get(c.client_id)), rank: 0 })),
    ...[...site.values()].map((s): Found => ({ id: s.id, kind: "site", title: s.name, sub: join(clientName.get(s.client_id), s.suburb), open: toSite(s.id), hay: hay(s.name, s.address, s.suburb, clientName.get(s.client_id)), rank: 0 })),
    ...assets.data.filter((a) => site.has(a.site_id)).map((a): Found => ({ id: a.id, kind: "asset", title: a.name, sub: join(a.make_model, site.get(a.site_id)?.name), open: toSite(a.site_id), hay: hay(a.name, a.make_model, a.serial, site.get(a.site_id)?.name), rank: 0 })),
  ];
}

/** Every word must match. What's named that way comes first, then what only mentions it (groups too, so "acme" + Enter opens Acme); open tickets before closed. */
export function searchAll(all: Found[], query: string): { kind: FoundKind; items: Found[]; more: number }[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  const words = q.split(" ").filter(Boolean);
  if (!words.length) return [];
  const number = /^(?:sng[- ]?)?(\d+)$/.exec(q)?.[1];
  const named = (f: Found) => {
    const title = f.title.toLowerCase();
    return number && f.code === `SNG-${number}` ? 0 : title.startsWith(q) ? 1 : words.every((w) => title.includes(w)) ? 2 : 3;
  };
  const score = (f: Found) => named(f) * 2 + f.rank;
  return ORDER.map((kind) => {
    const hits = all
      .filter((f) => f.kind === kind && words.every((w) => f.hay.includes(w)))
      .map((f) => ({ f, s: score(f) }))
      .sort((a, b) => a.s - b.s)
      .map((x) => x.f);
    return { kind, items: hits.slice(0, SHOW[kind]), more: Math.max(0, hits.length - SHOW[kind]), best: hits[0] ? named(hits[0]) : 9 };
  })
    .filter((g) => g.items.length)
    .sort((a, b) => a.best - b.best);
}
