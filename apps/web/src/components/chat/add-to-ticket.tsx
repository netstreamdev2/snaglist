"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IconArrowRight, IconCheck, IconClose, IconSearch, IconTicket } from "@/components/icons";
import { pickTickets, type ChatFile } from "@/lib/chat-core";
import { cn } from "@/lib/cn";
import { deskMeta, statusMeta, type Ticket } from "@/lib/mock-data";
import { prefersReducedMotion } from "@/lib/motion";
import { ticketLike } from "./ticket-picker";

/*
 * Add to a ticket (2026-12-05, the client asked): photos and voice notes
 * sent in chat (a broken router, a dead line) go onto the ticket they're
 * about, by whoever sent them or anyone who received them. The files are
 * copied as the person, so the database's rules decide: they must be able
 * to read the chat file (they're in the conversation) and be a member of
 * the ticket's workspace. They land in the ticket's private folder, show
 * in its photos, and its history says who added them. A line in the chat
 * says where they went. Videos stay in chat (tickets take photos and voice
 * notes).
 */

/** What can go on a ticket: photos and voice notes (tickets don't take videos). */
export const ticketable = (files: ChatFile[]) => files.filter((f) => f.kind === "image" || f.kind === "audio");

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "audio/webm": "webm", "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/3gpp": "3gp" };

/** Copy chat files onto a ticket, as the person: download from chat, upload to the ticket's folder, add the row. */
export async function addFilesToTicket(sb: SupabaseClient, { orgId, ticketId, files, onStep }: { orgId: string; ticketId: string; files: ChatFile[]; onStep?: (done: number, path: string) => void }) {
  let done = 0;
  for (const f of ticketable(files)) {
    const { data: blob, error } = await sb.storage.from("chat-files").download(f.path);
    if (error || !blob) throw new Error("That file couldn't be read from the chat.");
    const type = (f.mime || blob.type || (f.kind === "image" ? "image/jpeg" : "audio/webm")).split(";")[0]!.toLowerCase();
    const ext = EXT[type] ?? f.path.split(".").pop()?.toLowerCase() ?? (f.kind === "image" ? "jpg" : "webm");
    const path = `${orgId}/${ticketId}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from("ticket-files").upload(path, blob, { contentType: type, upsert: false });
    if (up.error) throw new Error(/mime|type/i.test(up.error.message) ? "Tickets take photos (JPEG, PNG, WebP) and voice notes." : "That didn't copy onto the ticket. Try again.");
    const { error: rowError } = await sb.from("ticket_attachments").insert({ org_id: orgId, ticket_id: ticketId, kind: f.kind === "image" ? "photo" : "voice", path, duration_ms: f.kind === "audio" ? (f.duration_ms ?? null) : null });
    if (rowError) throw new Error("The file copied but didn't attach. Try again.");
    onStep?.(++done, f.path);
  }
  return done;
}

const words = (files: ChatFile[]) => {
  const photos = files.filter((f) => f.kind === "image").length;
  const voices = files.filter((f) => f.kind === "audio").length;
  return [photos && `${photos} photo${photos === 1 ? "" : "s"}`, voices && `${voices} voice note${voices === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
};

/**
 * The dialog: what's going (thumbnails), the ticket it's going to (the one
 * the conversation mentions first, then yours, most urgent first; search
 * any number or word), then a check and a way to the ticket.
 */
export function AddToTicket({
  sb,
  orgId,
  me,
  files,
  urls,
  tickets,
  suggested,
  onClose,
  onAdded,
}: {
  sb: SupabaseClient;
  orgId: string;
  me: string;
  files: ChatFile[];
  urls: Record<string, string>;
  tickets: Ticket[];
  /** Tickets the conversation mentions near this message, nearest first. */
  suggested: string[];
  onClose: () => void;
  onAdded: (t: Ticket, what: string) => void;
}) {
  const going = useMemo(() => ticketable(files), [files]);
  const videos = files.filter((f) => f.kind === "video").length;
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);
  const [chosen, setChosen] = useState<Ticket | null>(null);
  const [state, setState] = useState<{ step: "pick" | "copying" | "done" | "error"; done: number; error?: string }>({ step: "pick", done: 0 });
  const input = useRef<HTMLInputElement>(null);
  const see = useMemo(() => ticketLike(me), [me]);
  const found = useMemo(() => {
    if (q.trim()) return pickTickets(tickets, q, see, 6);
    const named = suggested.map((code) => tickets.find((t) => t.code === code)).filter((t): t is Ticket => Boolean(t));
    const rest = pickTickets(tickets, "", see, 6).filter((t) => !named.some((n) => n.id === t.id));
    return [...named, ...rest].slice(0, 6);
  }, [tickets, q, see, suggested]);
  const target = chosen ?? found[pick] ?? null;
  // What already reached each ticket, so trying again after a failure doesn't add the same photo twice.
  const copied = useRef(new Map<string, Set<string>>());

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const go = async (t: Ticket) => {
    const have = copied.current.get(t.id) ?? new Set<string>();
    copied.current.set(t.id, have);
    setChosen(t);
    setState({ step: "copying", done: have.size });
    try {
      await addFilesToTicket(sb, {
        orgId,
        ticketId: t.id,
        files: going.filter((f) => !have.has(f.path)),
        onStep: (_, path) => {
          have.add(path);
          setState({ step: "copying", done: have.size });
        },
      });
      setState({ step: "done", done: going.length });
      onAdded(t, words(going));
      window.setTimeout(onClose, prefersReducedMotion() ? 2200 : 2600);
    } catch (e) {
      setState({ step: "error", done: 0, error: (e as Error).message });
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      return onClose();
    }
    if (!found.length || state.step !== "pick") return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setPick((p) => (p + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const t = found[pick];
      if (t) void go(t);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add to a ticket"
      data-look="glass"
      className="fixed inset-0 z-[75] grid place-items-start justify-center overflow-y-auto bg-[rgb(7_24_20/0.42)] px-4 pt-[10vh] pb-10 backdrop-blur-[8px] [animation:stage-veil-in_.3s_var(--ease-soft)_both]"
      onClick={(e) => e.target === e.currentTarget && state.step !== "copying" && onClose()}
      onKeyDown={(e) => e.key === "Escape" && state.step !== "copying" && onClose()}
    >
      <div className="glass w-full max-w-[520px] overflow-hidden rounded-[26px] [animation:pop-in_.4s_var(--ease-soft)_both]">
        <header className="flex items-start gap-3 px-5 pt-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-forest-700 text-paper shadow-[0_10px_22px_-12px_var(--color-forest-700)]">
            <IconTicket size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[22px] leading-tight text-ink">Add {words(going)} to a ticket</h2>
            <p className="mt-0.5 text-[13px] text-ink-3">They go into the ticket&rsquo;s photos, and its history says you added them.{videos ? ` ${videos === 1 ? "The video stays" : "Videos stay"} in chat.` : ""}</p>
          </div>
          <button type="button" onClick={onClose} disabled={state.step === "copying"} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-[rgb(16_36_31/0.06)] hover:text-ink disabled:opacity-40">
            <IconClose size={16} />
          </button>
        </header>

        {/* What's going */}
        <div className="mt-4 flex gap-2 overflow-x-auto px-5 pb-1">
          {going.map((f, i) =>
            f.kind === "image" ? (
              <span key={f.path} className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-sand-100 shadow-[0_0_0_1px_rgb(16_36_31/0.1)] [animation:pop-in_.35s_var(--ease-soft)_both]" style={{ animationDelay: `${i * 50}ms` }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived link */}
                {urls[f.path] ? <img src={urls[f.path]} alt="" className="size-full object-cover" /> : null}
                {state.step !== "pick" && i < state.done && (
                  <span className="absolute inset-0 grid place-items-center bg-forest-900/55 text-paper [animation:stage-veil-in_.25s_ease_both]">
                    <IconCheck size={20} strokeWidth={2.6} />
                  </span>
                )}
              </span>
            ) : (
              <span key={f.path} className="grid h-16 shrink-0 place-items-center rounded-xl bg-paper/80 px-3 text-[12px] font-semibold text-ink-2 shadow-[0_0_0_1px_rgb(16_36_31/0.1)]">
                Voice note{f.duration_ms ? ` · ${Math.round(f.duration_ms / 1000)}s` : ""}
              </span>
            ),
          )}
        </div>

        {state.step === "done" && target ? (
          <div className="grid place-items-center gap-3 px-5 pt-6 pb-6 text-center [animation:rise_.4s_var(--ease-soft)_both]">
            <span className="grid size-14 place-items-center rounded-full bg-forest-700 text-paper shadow-[0_14px_30px_-14px_var(--color-forest-700)] [animation:pop-in_.45s_var(--ease-soft)_both]">
              <IconCheck size={26} strokeWidth={2.6} />
            </span>
            <p className="font-display text-[20px] leading-tight text-ink">
              Added to <span className="font-mono text-[17px]">{target.code}</span>
            </p>
            <p className="max-w-sm text-[13.5px] text-ink-3">{target.title}</p>
            <Link href={`/tickets?ticket=${target.code}`} onClick={onClose} className="mt-1 inline-flex h-10 items-center gap-2 rounded-xl bg-forest-700 px-4 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800">
              Open the ticket <IconArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-4 px-5 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{q.trim() ? `${found.length || "No"} match${found.length === 1 ? "" : "es"}` : suggested.length ? "Mentioned here, then yours" : "Yours first, most urgent first"}</p>
            <ul role="listbox" aria-label="Tickets" className="stage-scroll mt-1.5 grid max-h-[300px] gap-1 px-3">
              {found.map((t, i) => {
                const on = state.step === "pick" ? i === pick : chosen?.id === t.id;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      disabled={state.step === "copying"}
                      onMouseEnter={() => state.step === "pick" && setPick(i)}
                      onClick={() => void go(t)}
                      className={cn("flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", on ? "bg-forest-700/10" : "hover:bg-[rgb(16_36_31/0.04)]")}
                    >
                      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: deskMeta[t.desk].color }} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-mono text-[12px] font-semibold text-ink">{t.code}</span>
                          {suggested.includes(t.code) && !q.trim() && <span className="rounded-md bg-forest-700 px-1.5 py-px text-[10px] font-semibold text-paper">Mentioned</span>}
                          <span className="text-[11.5px] text-ink-3">{t.closedAt ? "Closed" : statusMeta[t.status]?.label}</span>
                        </span>
                        <span className="mt-0.5 block text-[13.5px] leading-snug text-ink">
                          {t.title}
                          {t.client && <span className="text-ink-3"> · {t.client}</span>}
                        </span>
                      </span>
                      {state.step === "copying" && chosen?.id === t.id && <span className="mt-1 shrink-0 font-mono text-[11px] text-forest-700">{state.done}/{going.length}</span>}
                    </button>
                  </li>
                );
              })}
              {!found.length && <li className="px-3 py-3 text-[13px] text-ink-3">No ticket matches &ldquo;{q.trim()}&rdquo;. Try its number, or another word from the title.</li>}
            </ul>
            {state.step === "error" && <p className="mx-5 mt-2 rounded-xl bg-[#fbe9e6] px-3 py-2 text-[13px] text-breach">{state.error}</p>}
            <label className="m-3 mt-3 flex h-11 items-center gap-2 rounded-2xl bg-paper/80 px-3 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)] transition-shadow focus-within:shadow-[inset_0_0_0_2px_var(--color-forest-700)]">
              <IconSearch size={16} className="shrink-0 text-forest-700" />
              <input
                ref={input}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPick(0);
                  if (state.step === "error") setState({ step: "pick", done: 0 });
                }}
                onKeyDown={onKey}
                disabled={state.step === "copying"}
                placeholder="Search by SNG number, title or client"
                aria-label="Search tickets"
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
              />
              <span className="hidden text-[11px] text-ink-3 sm:inline">↑↓ · Enter</span>
            </label>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
