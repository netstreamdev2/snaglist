"use client";

import { useEffect, useState } from "react";
import { IconSignature } from "@/components/icons";
import type { Person } from "@/lib/mock-data";
import { localTime } from "@/lib/local-time";
import { createClient } from "@/lib/supabase/client";

/** The pad's own space on the phone: signatures are stored as SVG path data in 600 × 220. */
const PAD = { w: 600, h: 220 };

type Row = { id: string; signed_name: string | null; signature: string | null; rating: number | null; comment: string | null; no_signature: string | null; collected_by: string | null; signed_at: string };

/**
 * The client's sign-off on a closed job, as collected on the technician's phone:
 * the signature drawn back from its path, who signed, the rating and comment, who
 * collected it and when; or why nobody signed. Read as the viewer, so RLS decides.
 */
export function TicketSignoff({ ticketId, version, people }: { ticketId: string; version: number; people: Record<string, Person> }) {
  const [state, setState] = useState<{ id: string; row: Row | null } | null>(null);
  useEffect(() => {
    let alive = true;
    createClient()
      .from("ticket_signoffs")
      .select("id, signed_name, signature, rating, comment, no_signature, collected_by, signed_at")
      .eq("ticket_id", ticketId)
      .order("signed_at", { ascending: false })
      .limit(1)
      .then(({ data }) => alive && setState({ id: ticketId, row: ((data ?? [])[0] as Row | undefined) ?? null }));
    return () => {
      alive = false;
    };
  }, [ticketId, version]);

  const s = state?.id === ticketId ? state.row : null;
  if (!s) return null;
  const by = s.collected_by ? people[s.collected_by]?.name : undefined;

  return (
    <section className="rise glass-inset overflow-hidden rounded-[20px]" aria-label="Client sign-off">
      <header className="flex items-center gap-2 border-b border-[rgb(16_36_31/0.07)] px-4 py-3">
        <IconSignature size={18} className={s.signature ? "text-forest-700" : "text-ink-3"} />
        <h3 className="flex-1 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{s.signature ? "Client sign-off" : "No client signature"}</h3>
        <span className="code-tag text-[11px] text-ink-3">{localTime(s.signed_at)}</span>
      </header>
      <div className="space-y-3 p-4">
        {s.signature ? (
          <>
            <svg viewBox={`0 0 ${PAD.w} ${PAD.h}`} className="block w-full rounded-xl bg-[#fffdf8] shadow-[inset_0_0_0_1px_rgb(16_36_31/0.08)]" role="img" aria-label={`Signature of ${s.signed_name ?? "the client"}`}>
              <line x1={40} y1={170} x2={PAD.w - 40} y2={170} stroke="var(--color-sand-300)" strokeWidth={1.5} />
              <path d={s.signature} pathLength={1} className="draw" style={{ "--dur": "1.4s" } as React.CSSProperties} stroke="var(--color-ink)" strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="text-[14px] font-semibold text-ink">
              {s.signed_name}
              {by && <span className="font-normal text-ink-3"> · collected by {by}</span>}
            </p>
          </>
        ) : (
          <p className="text-[14px] text-ink-2">
            {s.no_signature}
            {by && <span className="text-ink-3"> · {by}</span>}
          </p>
        )}
        {s.rating ? (
          <p className="flex items-center gap-[3px]" aria-label={`Rated ${s.rating} out of 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={n <= s.rating! ? "size-3.5 rounded-[4px] border-[1.5px] border-forest-700 bg-forest-700" : "size-3.5 rounded-[4px] border-[1.5px] border-sand-400"} />
            ))}
            <span className="ml-1.5 text-[13px] font-semibold text-forest-700">{s.rating}/5</span>
          </p>
        ) : null}
        {s.comment && <p className="text-[14px] text-ink-2 italic">&ldquo;{s.comment}&rdquo;</p>}
      </div>
    </section>
  );
}
