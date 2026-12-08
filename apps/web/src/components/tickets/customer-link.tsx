"use client";

import { useEffect, useState, useTransition } from "react";
import { createCustomerLink, replyToCustomer, revokeCustomerLink } from "@/app/actions/customer-link";
import { IconChat, IconLink, IconMail, IconPhone, IconSend } from "@/components/icons";
import { useCanMove } from "./ticket-handling";
import type { Ticket } from "@/lib/mock-data";
import { localTime } from "@/lib/local-time";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/cn";

/*
 * The customer's private link, from the ticket drawer: share it (shown once,
 * since only a hash is kept), see whether they've opened it, stop it, and
 * the thread with the customer. Messages here are what the customer sees;
 * internal updates stay in the composer above. Who may share or answer is
 * the database's rule (the ticket's people, whoever logged it, an admin),
 * mirrored by useCanMove so the buttons only show where they'd work.
 */

type LinkRow = { id: string; hint: string; created_at: string; opened_count: number; last_opened_at: string | null };
type Message = { id: string; from_customer: boolean; name: string; body: string; at: string };

export function CustomerLink({ t, version }: { t: Ticket; version: number }) {
  const can = useCanMove(t);
  const [data, setData] = useState<{ id: string; link: LinkRow | null; messages: Message[] } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [reply, setReply] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    void Promise.all([
      supabase.from("ticket_links").select("id, hint, created_at, opened_count, last_opened_at").eq("ticket_id", t.id).is("revoked_at", null).maybeSingle(),
      supabase.from("ticket_messages").select("id, from_customer, name, body, at").eq("ticket_id", t.id).order("at"),
    ]).then(([l, m]) => alive && setData({ id: t.id, link: (l.data as LinkRow | null) ?? null, messages: (m.data ?? []) as Message[] }));
    return () => {
      alive = false;
    };
  }, [t.id, version, bump]);

  const mine = data?.id === t.id ? data : null;
  const link = mine?.link ?? null;
  const messages = mine?.messages ?? [];
  const contact = t.contactInfo;
  const first = contact?.name.split(" ")[0];
  const shareText = (url: string) => `Hi${first ? ` ${first}` : ""}, you can follow ${t.code} "${t.title}" and message us here: ${url}`;

  const make = () =>
    start(async () => {
      setErr(null);
      const r = await createCustomerLink(t.id);
      if (!r.ok) return setErr(r.error);
      setFresh(r.url);
      setCopied(false);
      setConfirmStop(false);
      setBump((b) => b + 1);
    });
  const stop = () =>
    start(async () => {
      setErr(null);
      const r = await revokeCustomerLink(t.id);
      if (!r.ok) return setErr(r.error);
      setFresh(null);
      setConfirmStop(false);
      setBump((b) => b + 1);
    });
  const send = () =>
    start(async () => {
      setErr(null);
      const r = await replyToCustomer(t.id, reply);
      if (!r.ok) return setErr(r.error);
      setReply("");
      setBump((b) => b + 1);
    });
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setErr("Couldn't copy: select the link and copy it.");
    }
  };

  // Only the people who can act on it see this panel, plus anyone once there's a thread.
  if (!can && !link && messages.length === 0) return null;

  return (
    <section className="glass-inset overflow-hidden rounded-[20px]" aria-label="Customer link">
      <header className="flex items-center gap-2 border-b border-[rgb(16_36_31/0.07)] px-4 py-3">
        <IconLink size={17} className={link ? "text-forest-700" : "text-ink-3"} />
        <h3 className="flex-1 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">Customer link</h3>
        {link && <span className="rounded-md bg-forest-700 px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-paper uppercase">Live</span>}
      </header>

      <div className="grid gap-3 p-4">
        {fresh ? (
          <div className="rise grid gap-2">
            <p className="text-[13px] text-ink-2">Send this to {contact?.name ?? "the customer"}. It shows this ticket only, and they can message you from it.</p>
            <div className="flex gap-2">
              <input readOnly value={fresh} onFocus={(e) => e.currentTarget.select()} aria-label="Customer link" className="h-9 min-w-0 flex-1 rounded-lg bg-forest-50 px-2.5 font-mono text-[11.5px] text-ink shadow-[inset_0_0_0_1.5px_var(--color-forest-700)] outline-none" />
              <button type="button" onClick={() => void copy(fresh)} className="h-9 shrink-0 rounded-lg bg-forest-700 px-3 text-[13px] font-semibold text-paper hover:bg-forest-800">
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`https://wa.me/${contact?.phone ? contact.phone.replace(/\D/g, "").replace(/^0/, "27") : ""}?text=${encodeURIComponent(shareText(fresh))}`} target="_blank" rel="noreferrer noopener" className="flex h-8 items-center gap-1.5 rounded-lg bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] px-2.5 text-[12.5px] font-semibold text-ink-2">
                <IconChat size={14} /> WhatsApp
              </a>
              {contact?.phone && (
                <a href={`sms:${contact.phone.replace(/\s+/g, "")}?body=${encodeURIComponent(shareText(fresh))}`} className="flex h-8 items-center gap-1.5 rounded-lg bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] px-2.5 text-[12.5px] font-semibold text-ink-2">
                  <IconPhone size={14} /> SMS
                </a>
              )}
              <a href={`mailto:${contact?.email ?? ""}?subject=${encodeURIComponent(`${t.code}: ${t.title}`)}&body=${encodeURIComponent(shareText(fresh))}`} className="flex h-8 items-center gap-1.5 rounded-lg bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] px-2.5 text-[12.5px] font-semibold text-ink-2">
                <IconMail size={14} /> Email
              </a>
            </div>
            <p className="text-[11.5px] text-ink-3">Shown once: only a fingerprint of it is kept. Lost it? Make a new one (the old one stops working).</p>
          </div>
        ) : link ? (
          <p className="text-[13px] text-ink-2">
            Sent link ending <span className="code-tag text-[11.5px]">…{link.hint}</span> · {link.opened_count ? `opened ${link.opened_count} time${link.opened_count === 1 ? "" : "s"}, last ${localTime(link.last_opened_at!)}` : "not opened yet"}
          </p>
        ) : (
          <p className="text-[13px] text-ink-2">Give {contact?.name ?? "the customer"} a private page for this ticket: its progress, the resolution and sign-off, and a thread with you. No account, nothing else in Snaglist. It stops 14 days after closing.</p>
        )}

        {can && (
          <div className="flex flex-wrap items-center gap-2">
            {!link ? (
              <button type="button" onClick={make} disabled={pending} className="flex h-9 items-center gap-2 rounded-xl bg-forest-700 px-3.5 text-[13px] font-semibold text-paper hover:bg-forest-800 disabled:opacity-50">
                <IconLink size={15} /> {pending ? "Making it…" : "Share with the customer"}
              </button>
            ) : confirmStop ? (
              <>
                <span className="text-[12.5px] text-ink-2">Stop it? The customer&apos;s page will say the link has ended.</span>
                <button type="button" onClick={stop} disabled={pending} className="h-8 rounded-lg bg-breach px-3 text-[12.5px] font-semibold text-paper disabled:opacity-50">
                  Stop link
                </button>
                <button type="button" onClick={() => setConfirmStop(false)} className="h-8 px-2 text-[12.5px] font-semibold text-ink-2">
                  Keep
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={make} disabled={pending} className="h-8 rounded-lg bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] px-3 text-[12.5px] font-semibold text-ink-2 disabled:opacity-50">
                  New link
                </button>
                <button type="button" onClick={() => setConfirmStop(true)} className="h-8 px-2 text-[12.5px] font-semibold text-breach">
                  Stop link
                </button>
              </>
            )}
          </div>
        )}

        {/* The thread the customer sees */}
        {(messages.length > 0 || link) && (
          <div className="grid gap-2 border-t border-[rgb(16_36_31/0.07)] pt-3">
            <p className="text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">With the customer · they see this</p>
            {messages.map((m) => (
              <div key={m.id} className={cn("rounded-2xl p-3 text-[13.5px]", m.from_customer ? "mr-6 rounded-bl-md bg-[#fbf3e6] shadow-[inset_0_0_0_1px_rgb(184_135_58/0.3)]" : "ml-6 rounded-br-md bg-paper/90 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)]")}>
                <p className="flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-ink">{m.from_customer ? `${m.name} · customer` : m.name}</span>
                  <span className="shrink-0 font-mono text-[10.5px] text-ink-3">{localTime(m.at)}</span>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{m.body}</p>
              </div>
            ))}
            {can && link && (
              <div className="flex gap-2">
                <textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && reply.trim()) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  rows={2}
                  maxLength={2000}
                  placeholder="Write to the customer…"
                  aria-label="Write to the customer"
                  className="min-w-0 flex-1 resize-none rounded-xl bg-paper/90 px-3 py-2 text-[13.5px] shadow-[inset_0_0_0_1px_rgb(16_36_31/0.12)] outline-none focus:shadow-[inset_0_0_0_2px_#b8873a]"
                />
                <button type="button" onClick={send} disabled={pending || !reply.trim()} aria-label="Send to the customer" className="grid w-11 shrink-0 place-items-center rounded-xl bg-[#b8873a] text-paper hover:bg-[#9c7230] disabled:opacity-40">
                  <IconSend size={16} />
                </button>
              </div>
            )}
          </div>
        )}
        {err && <p className="text-[12.5px] font-semibold text-breach">{err}</p>}
      </div>
    </section>
  );
}
