"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { answerSupportRequest, endSupportAccess, grantSupportAccess } from "@/app/actions/support";
import { cn } from "@/lib/cn";
import { DURATIONS, durationLabel, durationShort, type SupportGrant, type SupportRequest } from "@/lib/support";
import { IconChat, IconCheck, IconClose, IconLock, IconShield, IconTeam, IconTicket } from "@/components/icons";

/* ─────────────────────────────────────────────────────────────
   Support access, from the customer's side. Locked by default.
   An admin opens it for a set time with a reason (and chooses
   whether chat is included), watches it count down, and can end
   it at any moment. Every support visit shows up here and in the
   audit log.
   ───────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");

/** Live time left, ticking each second. Renders nothing until mounted, so server and browser agree. */
function useRemaining(startsIso: string, expiresIso: string) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 1000);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
    };
  }, []);
  if (now === null) return null;
  const start = new Date(startsIso).getTime();
  const end = new Date(expiresIso).getTime();
  const left = Math.max(0, end - now);
  const s = Math.floor(left / 1000);
  return {
    clock: `${s >= 86400 ? `${Math.floor(s / 86400)}d ` : ""}${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`,
    fraction: end > start ? left / (end - start) : 0,
    over: left === 0,
  };
}

/** A sharp on/off switch: a square that slides along a rectangular track. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn("relative h-7 w-12 shrink-0 border transition-colors duration-300", on ? "border-forest-700 bg-forest-700" : "border-sand-400 bg-sand-200")}
    >
      <span className={cn("absolute top-[3px] left-[3px] size-5 bg-paper shadow-[0_1px_2px_rgb(16_36_31/0.3)] transition-transform duration-300 ease-soft", on && "translate-x-5")} />
    </button>
  );
}

/** Durations as one joined, sharp control; a forest block slides to the chosen one. */
export function DurationPicker({ value, onChange, max }: { value: number; onChange: (h: number) => void; max?: number }) {
  const refs = useRef(new Map<number, HTMLButtonElement>());
  const block = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = refs.current.get(value);
    if (!el || !block.current) return;
    block.current.style.width = `${el.offsetWidth}px`;
    block.current.style.transform = `translateX(${el.offsetLeft}px)`;
  }, [value]);
  return (
    <div role="radiogroup" aria-label="How long" className="relative grid grid-cols-5 border border-sand-300 bg-paper">
      <span ref={block} aria-hidden="true" className="absolute inset-y-0 left-0 bg-forest-800 transition-[transform,width] duration-500 ease-soft" />
      {DURATIONS.map((h) => (
        <button
          key={h}
          ref={(el) => {
            if (el) refs.current.set(h, el);
          }}
          type="button"
          role="radio"
          aria-checked={value === h}
          disabled={max !== undefined && h > max}
          onClick={() => onChange(h)}
          className={cn("relative z-10 h-12 text-center transition-colors duration-300 not-first:border-l not-first:border-sand-300 disabled:cursor-not-allowed disabled:text-ink-3/50", value === h ? "text-paper" : "text-ink-2 hover:text-ink")}
        >
          <span className="code-tag block text-[15px] font-semibold">{durationShort(h)}</span>
          <span className="block text-[10.5px] opacity-80">{h === 1 ? "quick look" : h === 8 ? "a workday" : h === 24 ? "a day" : h === 72 ? "a few days" : "a week"}</span>
        </button>
      ))}
    </div>
  );
}

function ScopeTile({ icon, title, note, open, index }: { icon: ReactNode; title: string; note: string; open: boolean; index: number }) {
  return (
    <li
      className={cn("rise relative flex items-start gap-3 border p-3.5 transition-colors duration-500", open ? "border-forest-200 bg-forest-50" : "border-sand-300 bg-paper")}
      style={{ "--i": index } as CSSProperties}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center transition-colors duration-500", open ? "bg-forest-700 text-paper" : "bg-sand-100 text-ink-3")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-ink">{title}</span>
        <span className="block text-xs leading-snug text-ink-3">{note}</span>
      </span>
      <span key={String(open)} className={cn("pop-in grid size-6 shrink-0 place-items-center [--d:0s]", open ? "text-forest-700" : "text-ink-3")} aria-label={open ? "Open to support" : "Locked"}>
        {open ? <IconCheck size={16} strokeWidth={2.4} /> : <IconLock size={15} />}
      </span>
    </li>
  );
}

/** Snaglist support is asking. The admin approves (shorter, or without chat) or declines. */
function RequestCard({ request, orgName, pending, onAnswer }: { request: SupportRequest; orgName: string; pending: boolean; onAnswer: (approve: boolean, hours: number, chat: boolean) => void }) {
  const [hours, setHours] = useState(request.hours);
  const [chat, setChat] = useState(request.includeChat);
  return (
    <section aria-label="Support is asking for access" className="panel-in relative overflow-hidden border border-[#e2cc8f] bg-[#fbf4e1]">
      {/* A slow sweep along the top edge: something is waiting for you */}
      <span aria-hidden="true" className="request-sweep absolute inset-x-0 top-0 h-[3px]" />
      <div className="flex flex-wrap items-start gap-5 p-5 sm:p-6">
        <span className="relative grid size-14 shrink-0 place-items-center bg-forest-950 text-sand-400">
          <span aria-hidden="true" className="ring-out absolute -inset-1 border-2 border-sand-500" />
          <IconShield size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="print-label text-[#8a6a1c]">Request · {request.createdAt}</p>
          <h2 className="mt-1 font-display text-[24px] leading-tight font-[440] text-ink">
            {request.requesterName} from Snaglist support asks to look inside {orgName}
          </h2>
          <p className="mt-2 border-l-2 border-[#c9a54a] pl-3 text-[14px] text-ink-2 italic">&ldquo;{request.reason}&rdquo;</p>
          <p className="mt-2 text-[13px] text-ink-3">
            Asked for <strong className="font-semibold text-ink">{durationLabel(request.hours)}</strong> · {request.includeChat ? "with chat" : "without chat"}. Nothing opens unless you approve.
          </p>
        </div>
      </div>
      <div className="grid gap-4 border-t border-[#e2cc8f] bg-paper/60 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <div>
          <p className="mb-2 text-[13px] font-semibold text-ink">
            How long? <span className="font-normal text-ink-3">Up to what they asked for.</span>
          </p>
          <DurationPicker value={hours} onChange={setHours} max={request.hours} />
        </div>
        <div className="flex items-center gap-4 border border-sand-300 bg-paper p-4">
          <IconChat size={20} className={cn("shrink-0 transition-colors", chat ? "text-forest-700" : "text-ink-3")} />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-ink">Include chat</p>
            <p className="text-xs text-ink-3">
              {request.includeChat ? (chat ? "Support may read channels and messages." : "Left out: support won’t see chat.") : "Support didn’t ask for chat, so it stays closed."}
            </p>
          </div>
          {request.includeChat && <Switch on={chat} onChange={setChat} label="Include chat" />}
        </div>
        <div className="flex flex-wrap gap-2 lg:col-span-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => onAnswer(true, hours, chat)}
            className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50"
          >
            <IconCheck size={17} strokeWidth={2.2} />
            Approve for {durationLabel(hours)}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => onAnswer(false, hours, false)}
            className="inline-flex h-11 items-center gap-2 border border-sand-300 bg-paper px-4 text-[13.5px] font-medium text-ink transition hover:border-breach hover:text-breach disabled:opacity-50"
          >
            <IconClose size={15} />
            Decline
          </button>
        </div>
      </div>
    </section>
  );
}

export function SupportAccess({
  orgId,
  orgName,
  grants,
  visits,
  request,
}: {
  orgId: string;
  orgName: string;
  grants: SupportGrant[];
  visits: { who: string; what: string; at: string }[];
  request: SupportRequest | null;
}) {
  const router = useRouter();
  const live = grants.find((g) => g.state === "live") ?? null;
  const [composing, setComposing] = useState(false);
  const [hours, setHours] = useState<number>(24);
  const [reason, setReason] = useState("");
  const [chat, setChat] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; n: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const remaining = useRemaining(live?.startsIso ?? new Date(0).toISOString(), live?.expiresIso ?? new Date(0).toISOString());

  // Worked out when the form opens or the duration changes, never during render.
  const [until, setUntil] = useState("");
  const untilFor = (h: number) =>
    new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(Date.now() + h * 3600e3));
  const pickHours = (h: number) => {
    setHours(h);
    setUntil(untilFor(h));
  };

  function act(fn: () => ReturnType<typeof grantSupportAccess>, after?: () => void) {
    startTransition(async () => {
      const r = await fn();
      setMessage((m) => ({ ok: r.ok, text: r.ok ? r.message : r.error, n: (m?.n ?? 0) + 1 }));
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  }

  const scope = [
    { icon: <IconTeam size={18} />, title: "Members, roles and titles", note: "Who's in the workspace and what they do.", open: Boolean(live) },
    { icon: <IconShield size={18} />, title: "Invitations and audit log", note: "Open invites and the record of changes.", open: Boolean(live) },
    { icon: <IconTicket size={18} />, title: "Tickets, clients and sites", note: "Included once they move into the database.", open: Boolean(live) },
    { icon: <IconChat size={18} />, title: "Chat", note: live?.includeChat ? "Included in this grant." : "Never, unless you switch it on.", open: Boolean(live?.includeChat) },
  ];

  return (
    <div className="space-y-5">
      {request && !live && (
        <RequestCard
          key={request.id}
          request={request}
          orgName={orgName}
          pending={pending}
          onAnswer={(approve, h, c) => act(() => answerSupportRequest({ orgId, requestId: request.id, approve, hours: h, includeChat: c }))}
        />
      )}

      {/* Status */}
      {live ? (
        <section key={`live-${live.id}`} aria-label="Support access is on" className="grain-dark panel-in relative overflow-hidden bg-forest-900 text-on-dark">
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(70%_140%_at_100%_0%,rgb(37_93_80/0.9),transparent_70%)]" />
          <div className="flex flex-wrap items-center gap-5 p-5 sm:p-6">
            <span className="relative grid size-14 shrink-0 place-items-center bg-sand-400 text-forest-950">
              <span aria-hidden="true" className="ring-out absolute -inset-1 border-2 border-sand-400" />
              <IconShield size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="print-label text-sand-400">Support access is open</p>
              <h2 className="mt-1 font-display text-[24px] leading-tight font-[440] text-paper">Snaglist support can see {orgName}</h2>
              <p className="mt-1.5 text-[13px] text-on-dark-2">
                Until {live.expiresAt} · granted by {live.grantedBy} · {live.includeChat ? "chat included" : "chat not included"}
              </p>
              <p className="mt-2 border-l-2 border-sand-400/60 pl-3 text-[13px] text-on-dark italic">&ldquo;{live.reason}&rdquo;</p>
            </div>
            <div className="text-right">
              <p className="print-label text-on-dark-3">Time left</p>
              <p className="code-tag mt-1 text-[28px] font-semibold text-paper tabular-nums" aria-live="off">
                {remaining?.clock ?? "--:--:--"}
              </p>
            </div>
          </div>
          <div className="h-1.5 bg-on-dark/10">
            <div className="h-full bg-sand-400 transition-[width] duration-1000 ease-linear" style={{ width: `${(remaining?.fraction ?? 1) * 100}%` }} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-on-dark/10 px-5 py-3 sm:px-6">
            <p className="text-xs text-on-dark-3">Every page support opens is recorded below and in your audit log.</p>
            <button
              type="button"
              disabled={pending}
              onClick={() => act(() => endSupportAccess({ orgId }))}
              className="inline-flex h-10 items-center gap-2 bg-paper px-4 text-[13px] font-semibold text-breach transition hover:bg-[#fbe9e6] disabled:opacity-60"
            >
              <IconClose size={15} />
              End access now
            </button>
          </div>
        </section>
      ) : (
        <section key="locked" aria-label="Support access is off" className="paper-edge panel-in bg-paper">
          <div className="flex flex-wrap items-center gap-5 p-5 sm:p-6">
            <span className="grid size-14 shrink-0 place-items-center bg-forest-50 text-forest-700">
              <IconLock size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="print-label text-forest-700">Locked</p>
              <h2 className="mt-1 font-display text-[24px] leading-tight font-[440] text-ink">Snaglist support can&rsquo;t see inside {orgName}</h2>
              <p className="mt-1 max-w-2xl text-[13.5px] text-ink-3">
                When you want our team to help, open access for a set time. You choose how long and what it&rsquo;s for, and you can end it whenever you like.
              </p>
            </div>
            {!composing && !request && (
              <button
                type="button"
                onClick={() => {
                  setUntil(untilFor(hours));
                  setComposing(true);
                }} className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800">
                <IconShield size={17} />
                Grant support access
              </button>
            )}
          </div>

          {/* The grant form unfolds */}
          <div className={cn("grid transition-[grid-template-rows] duration-500 ease-soft", composing ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <div className="overflow-hidden">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  act(() => grantSupportAccess({ orgId, hours, reason, includeChat: chat }), () => {
                    setComposing(false);
                    setReason("");
                    setChat(false);
                  });
                }}
                className="space-y-5 border-t border-sand-300/70 p-5 sm:p-6"
                aria-hidden={!composing}
              >
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-ink">1. How long can support look?</p>
                  <DurationPicker value={hours} onChange={pickHours} />
                </div>
                <label className="block">
                  <span className="mb-2 flex items-baseline justify-between text-[13px] font-semibold text-ink">
                    2. What should we help with?
                    <span className={cn("code-tag text-[10.5px] font-normal", reason.length > 200 ? "text-breach" : "text-ink-3")}>{reason.length}/200</span>
                  </span>
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    maxLength={220}
                    placeholder="e.g. Invites aren't arriving for two new technicians"
                    className="w-full resize-none border border-sand-300 bg-paper px-3 py-2.5 text-[14px] text-ink transition-colors outline-none placeholder:text-ink-3/80 hover:border-sand-500 focus:border-forest-700"
                  />
                </label>
                <div className="flex items-start gap-4 border border-sand-300 p-4">
                  <IconChat size={20} className={cn("mt-0.5 shrink-0 transition-colors", chat ? "text-forest-700" : "text-ink-3")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-ink">3. Include chat?</p>
                    <p className="text-xs text-ink-3">{chat ? "Support may read channels and messages during this grant." : "Off: support never sees your channels or messages."}</p>
                  </div>
                  <Switch on={chat} onChange={setChat} label="Include chat" />
                </div>
                <p key={`${hours}-${chat}`} className="panel-in border-l-2 border-forest-700 bg-forest-50/70 px-3 py-2.5 text-[13px] text-ink-2 [--d:0s]">
                  Support will see members, titles, invitations and the audit log{chat ? ", and chat," : ""} until <strong className="font-semibold text-ink">{until}</strong>. Then it locks again by itself.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={pending || reason.trim().length < 3}
                    className="inline-flex h-11 items-center gap-2 bg-forest-700 px-5 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50"
                  >
                    <IconShield size={17} />
                    Grant access for {durationLabel(hours)}
                  </button>
                  <button type="button" onClick={() => setComposing(false)} className="h-11 border border-sand-300 px-4 text-[13.5px] font-medium text-ink transition hover:border-forest-700">
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>
      )}

      {message && (
        <p key={message.n} role="status" className={cn("panel-in flex items-center gap-2 border-l-2 px-3 py-2 text-[13px]", message.ok ? "border-forest-700 bg-forest-50 text-forest-800" : "border-breach bg-[#fbe9e6] text-breach")}>
          {message.ok ? <IconCheck size={15} strokeWidth={2.4} /> : <IconClose size={15} />}
          {message.text}
        </p>
      )}

      {/* What support can see right now */}
      <section aria-labelledby="scope-title">
        <h3 id="scope-title" className="mb-3 font-display text-[20px] font-[450] text-ink">
          What support can see {live ? "now" : "when you open access"}
        </h3>
        <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {scope.map((s, i) => (
            <ScopeTile key={s.title} index={i} {...s} />
          ))}
        </ul>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="paper-edge bg-paper" aria-labelledby="visits-title">
          <h3 id="visits-title" className="border-b border-sand-300/70 px-5 py-3.5 font-display text-[18px] font-[450] text-ink">
            Support visits
          </h3>
          {visits.length ? (
            <ol className="divide-y divide-sand-300/70">
              {visits.map((v, i) => (
                <li key={`${v.at}-${i}`} className="rise flex items-center gap-3 px-5 py-2.5 text-[13px]" style={{ "--i": i } as CSSProperties}>
                  <span className="grid size-7 shrink-0 place-items-center bg-forest-950 text-sand-400">
                    <IconShield size={14} />
                  </span>
                  <span className="min-w-0 flex-1 text-ink-2">
                    <span className="font-semibold text-ink">{v.who}</span> (Snaglist support) viewed {v.what}
                  </span>
                  <time className="code-tag shrink-0 text-[10.5px] text-ink-3">{v.at}</time>
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-5 py-6 text-sm text-ink-3">Support hasn&rsquo;t looked inside your workspace.</p>
          )}
        </section>
        <section className="paper-edge bg-paper" aria-labelledby="grants-title">
          <h3 id="grants-title" className="border-b border-sand-300/70 px-5 py-3.5 font-display text-[18px] font-[450] text-ink">
            Past grants
          </h3>
          {grants.filter((g) => g.state !== "live").length ? (
            <ol className="divide-y divide-sand-300/70">
              {grants
                .filter((g) => g.state !== "live")
                .map((g, i) => (
                  <li key={g.id} className="rise px-5 py-3 text-[13px]" style={{ "--i": i } as CSSProperties}>
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{g.grantedBy}</span>
                      <span className="text-ink-3">granted access {g.startsAt}</span>
                      <span className={cn("print-label ml-auto border px-1.5 py-0.5", g.state === "ended" ? "border-sand-300 text-ink-2" : "border-sand-300 bg-sand-50 text-ink-3")}>
                        {g.state === "ended" ? `Ended by ${g.endedBy?.split(" ")[0]}` : "Expired"}
                      </span>
                    </p>
                    <p className="mt-1 truncate text-xs text-ink-3 italic">&ldquo;{g.reason}&rdquo;</p>
                  </li>
                ))}
            </ol>
          ) : (
            <p className="px-5 py-6 text-sm text-ink-3">No past grants.</p>
          )}
        </section>
      </div>
    </div>
  );
}
