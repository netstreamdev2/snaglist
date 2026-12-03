import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { Suspense, type CSSProperties } from "react";
import { LogoMark } from "@/components/brand/logo";
import { CustomerReply, KeepFresh } from "@/components/customer/customer-reply";
import { IconCheck, IconHeadset } from "@/components/icons";
import { CUSTOMER_STATUS, CUSTOMER_TRACK, when, type PublicTicket } from "@/lib/customer-link";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";

/*
 * A customer's private ticket page: /t/<token>, no account. The database
 * (public_ticket) checks the token and returns only customer-safe fields:
 * status, the steps (no notes), first names, the resolution and sign-off,
 * and the thread with the team. Nothing else in the workspace is reachable
 * from here: the page holds no session and links nowhere inside the app.
 */

export const metadata: Metadata = {
  title: "Your ticket",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const TOKEN = /^[A-Za-z0-9_-]{30,60}$/;

async function load(token: string): Promise<PublicTicket | null> {
  if (!TOKEN.test(token)) return null;
  // Anonymous on purpose: the customer has no account, and a staff member opening it sees what the customer sees.
  const anon = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await anon.rpc("public_ticket", { _token: token });
  if (error || !data) return null;
  return data as PublicTicket;
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="min-h-dvh bg-sand-100 px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[600px]">
        <Suspense fallback={<p className="py-24 text-center text-[14px] text-ink-3">Opening your ticket…</p>}>
          <TicketView params={params} />
        </Suspense>
        <footer className="mt-10 flex items-center justify-center gap-2 text-[12px] text-ink-3">
          <LogoMark className="h-4 w-auto text-forest-700" aria-hidden="true" />
          Tracked with Snaglist
        </footer>
      </div>
    </main>
  );
}

async function TicketView({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await load(token);
  if (!t) return <Ended />;

  const status = CUSTOMER_STATUS[t.status];
  const at = CUSTOMER_TRACK.findIndex((s) => (s.statuses as readonly string[]).includes(t.status));
  const waiting = t.status === "waiting_client" || t.status === "third_party";

  return (
    <article className="grid gap-5">
      <KeepFresh />
      <header className="rise">
        <p className="print-label text-ink-3">{t.workspace}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="code-tag text-[12px] font-semibold text-ink">{t.code}</span>
          <span className={t.status === "done" ? "bg-forest-700 px-2 py-0.5 text-[11.5px] font-semibold text-paper" : waiting ? "border border-[#b8873a] px-2 py-0.5 text-[11.5px] font-semibold text-[#8a6224]" : "border border-forest-700 px-2 py-0.5 text-[11.5px] font-semibold text-forest-800"}>{status.label}</span>
        </div>
        <h1 className="font-display mt-3 text-[30px] leading-[1.12] tracking-[-0.01em] text-ink sm:text-[36px]">{t.title}</h1>
        {(t.client || t.site) && <p className="mt-2 text-[14px] text-ink-2">{[t.client, t.site].filter(Boolean).join(" · ")}</p>}
      </header>

      {/* Where it stands */}
      <section className="rise card-lift border border-sand-300 bg-paper" style={{ "--i": 1 } as CSSProperties} aria-label="Progress">
        <div className="px-5 pt-5">
          <p className="text-[17px] font-semibold text-ink">{status.label}</p>
          <p className="mt-1 text-[14px] text-ink-2">{status.line}</p>
        </div>
        <ol className="mt-5 grid grid-cols-3 border-t border-sand-200">
          {CUSTOMER_TRACK.map((s, i) => {
            const done = i < at || (i === at && t.status === "done");
            const now = i === at && t.status !== "done";
            return (
              <li key={s.key} className="relative px-4 py-3.5">
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] origin-left bg-forest-700 transition-transform duration-700" style={{ transform: `scaleX(${i <= at ? 1 : 0})`, transitionDelay: `${i * 140}ms` }} />
                <span className="flex items-center gap-2">
                  <span className={done ? "grid size-4 place-items-center bg-forest-700 text-paper" : now ? "relative size-4 border-2 border-forest-700 bg-paper live-node" : "size-4 border-2 border-sand-400"}>{done && <IconCheck size={11} />}</span>
                  <span className={i <= at ? "text-[13px] font-semibold text-ink" : "text-[13px] text-ink-3"}>{s.label}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <dl className="grid grid-cols-2 gap-px border-t border-sand-200 bg-sand-200 text-[13px]">
          <div className="bg-paper px-5 py-3">
            <dt className="print-label text-ink-3">Logged</dt>
            <dd className="mt-1 text-ink">{when(t.logged_at)}</dd>
          </div>
          <div className="bg-paper px-5 py-3">
            <dt className="print-label text-ink-3">{t.team.length > 1 ? "Working on it" : "Looking after it"}</dt>
            <dd className="mt-1 text-ink">{t.team.length ? t.team.join(", ") : "Being assigned"}</dd>
          </div>
        </dl>
      </section>

      {/* Resolved: what was done and the sign-off */}
      {t.status === "done" && (t.resolution || t.signoff) && (
        <section className="rise border border-sand-300 bg-paper p-5" style={{ "--i": 2 } as CSSProperties} aria-label="Resolution">
          <h2 className="print-label text-ink-3">What we did</h2>
          {t.resolution && <p className="mt-2 text-[15px] leading-relaxed text-ink">{t.resolution}</p>}
          {t.signoff?.signature && (
            <div className="mt-4 border-t border-sand-200 pt-4">
              <svg viewBox="0 0 600 220" className="block w-full max-w-[360px] border border-sand-200 bg-[#fffdf8]" role="img" aria-label={`Signed by ${t.signoff.name ?? "you"}`}>
                <line x1={40} y1={170} x2={560} y2={170} stroke="var(--color-sand-300)" strokeWidth={1.5} />
                <path d={t.signoff.signature} pathLength={1} className="draw" style={{ "--dur": "1.4s" } as CSSProperties} stroke="var(--color-ink)" strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="mt-2 text-[13px] text-ink-2">
                Signed off by <span className="font-semibold text-ink">{t.signoff.name}</span> · {when(t.signoff.at)}
              </p>
            </div>
          )}
        </section>
      )}

      {/* The steps so far, in plain words */}
      {t.steps.length > 0 && (
        <section className="rise" style={{ "--i": 3 } as CSSProperties} aria-label="What happened">
          <h2 className="print-label mb-2 text-ink-3">What happened</h2>
          <ol className="grid gap-0 border-l border-sand-300 pl-4">
            <li className="relative pb-3 text-[13.5px] text-ink-2">
              <span aria-hidden="true" className="absolute top-1.5 -left-[20.5px] size-2 bg-sand-400" />
              Logged · <span className="font-mono text-[12px]">{when(t.logged_at)}</span>
            </li>
            {t.steps.map((s, i) => (
              <li key={i} className="relative pb-3 text-[13.5px] text-ink-2">
                <span aria-hidden="true" className={`absolute top-1.5 -left-[20.5px] size-2 ${i === t.steps.length - 1 ? "bg-forest-700" : "bg-sand-400"}`} />
                {s.reopened ? "Reopened: " : ""}
                {CUSTOMER_STATUS[s.to as PublicTicket["status"]]?.label ?? s.to} · <span className="font-mono text-[12px]">{when(s.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* The thread with the team */}
      <section className="rise grid gap-3" style={{ "--i": 4 } as CSSProperties} aria-label="Messages">
        <h2 className="print-label text-ink-3">Messages</h2>
        {t.messages.length === 0 && <p className="text-[13.5px] text-ink-3">No messages yet. Anything to add? Write to the team below.</p>}
        {t.messages.map((m, i) => (
          <div key={i} className={m.from_customer ? "ml-8 border border-sand-300 bg-sand-50 p-3.5" : "mr-8 border-l-[3px] border-forest-700 bg-paper p-3.5"}>
            <p className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span className="font-semibold text-ink">{m.from_customer ? m.name : `${m.name} · ${t.workspace}`}</span>
              <span className="shrink-0 font-mono text-[11px] text-ink-3">{when(m.at)}</span>
            </p>
            <p className="mt-1.5 text-[14.5px] leading-relaxed whitespace-pre-wrap text-ink">{m.body}</p>
          </div>
        ))}
        <CustomerReply token={token} />
      </section>

      <p className="border-t border-sand-300 pt-4 text-[12px] leading-relaxed text-ink-3">
        This page is private to you: anyone with the link can see it, so share it carefully. It shows this one request only.
        {t.expires_at ? ` It stops working on ${when(t.expires_at)}.` : " It stops working 14 days after the request is resolved."} For anything urgent, phone {t.workspace}.
      </p>
    </article>
  );
}

function Ended() {
  return (
    <section className="rise grid justify-items-center gap-3 py-20 text-center">
      <span className="grid size-14 place-items-center bg-paper text-forest-700 ring-1 ring-sand-300">
        <IconHeadset size={26} />
      </span>
      <h1 className="font-display text-[30px] leading-tight text-ink">This link has ended</h1>
      <p className="max-w-sm text-[14px] text-ink-2">It may have been replaced by a newer one, stopped by the team, or the request was resolved a while ago. Phone your provider and they can send a fresh link.</p>
    </section>
  );
}
