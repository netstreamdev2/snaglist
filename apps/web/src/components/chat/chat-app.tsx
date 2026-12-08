"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { IconArrowDown, IconArrowRight, IconAt, IconCamera, IconCheck, IconClose, IconHash, IconLock, IconPlus, IconSearch, IconSend, IconTerminal, IconTicket } from "@/components/icons";
import { useLive, usePeople } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { COMMANDS, clockOf, dayLabel, EMOJIS, firstName, LIMITS, mentionFor, messageFromRow, nameIndex, parseCommand, pickTickets, QUICK_REACTIONS, sizeLabel, TOKEN, type ChatChannel, type ChatFile, type ChatMessage, type ChatPerson, type ChatReaction, type ChatTranscript } from "@/lib/chat-core";
import { deleteMessage, editMessage, loadChannels, loadMessage, loadMessages, loadReactions, loadTranscripts, markRead, openDm, runCommand, sendMessage, signFiles, toggleReaction } from "@/lib/chat-data";
import { cn } from "@/lib/cn";
import { kitFor } from "@/lib/kits";
import { deskMeta, statusMeta, type Ticket } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import { TicketPeek, TicketPeekContext } from "./ticket-peek";
import { TicketPicker, TicketRow, ticketLike } from "./ticket-picker";
import { Attachments, Lightbox, refuse, requestTranscript, TranscriptsContext, uploadChatFile, useRecorder, type Recording, type TranscriptsApi, type Viewable } from "./media";
import { AddToTicket, ticketable } from "./add-to-ticket";

/* ─────────────────────────────────────────────────────────────
   Chat on the console, on real data, the same conversations as the
   phone and live both ways (Supabase Realtime): channels for the whole
   workspace and direct messages between two people. @mentions, @SNG
   ticket chips, / commands, replies, reactions, edits and deletes of
   your own messages, photos, short videos and voice notes. In glass
   since 2026-12-05: the rail in deep forest glass, the conversation on
   frosted paper, rounded bubbles in your kit. Photos and voice notes
   can be added to a ticket from any message (AddToTicket).
   ───────────────────────────────────────────────────────────── */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANNEL_ORDER = ["general", "support", "field", "dev"];
const GROUP_MS = 5 * 60 * 1000;

type Pending = { id: string; file: File; preview: string | null; state: "uploading" | "ready" | "failed"; done?: ChatFile; error?: string };
type Suggestion = { key: string; insert: string; label: ReactNode; hint?: string };

/* ── Little pieces ────────────────────────────────────────── */

function TicketChip({ t }: { t: Ticket }) {
  const peek = useContext(TicketPeekContext);
  if (peek)
    return (
      <span className="ticket-chip-edge mx-0.5 inline-flex max-w-full align-baseline">
        <button type="button" onClick={() => peek(t)} title={`${t.code} · ${t.title}`} className="ticket-chip inline-flex max-w-full items-center gap-1.5 bg-paper py-px pr-2.5 pl-2.5 text-[12.5px] transition-colors hover:bg-forest-50">
          <span className="size-1.5 shrink-0" style={{ background: deskMeta[t.desk].color }} aria-hidden="true" />
          <span className="font-mono text-[11px] font-semibold text-ink">{t.code}</span>
          <span className="h-3 shrink-0 border-l border-dashed border-sand-400" aria-hidden="true" />
          <span className="max-w-[24ch] truncate text-ink-2">{t.title}</span>
        </button>
      </span>
    );
  return (
    <Link href={`/tickets?ticket=${t.code}`} className="group/ref relative mx-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md bg-paper/90 px-1.5 py-px align-baseline text-[12.5px] shadow-[inset_0_0_0_1px_rgb(16_36_31/0.12)] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]">
      <span className="size-1.5 shrink-0" style={{ background: deskMeta[t.desk].color }} aria-hidden="true" />
      <span className="font-mono text-[11px] font-semibold text-ink">{t.code}</span>
      <span className="max-w-[24ch] truncate text-ink-2">{t.title}</span>
      <span className="pointer-events-none invisible absolute bottom-full left-0 z-30 mb-2 w-72 translate-y-1 rounded-2xl bg-paper p-3 text-left opacity-0 shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_18px_36px_-12px_rgb(10_33_28/0.35)] transition-all duration-200 group-hover/ref:visible group-hover/ref:translate-y-0 group-hover/ref:opacity-100">
        <span className="block font-mono text-[11px] font-semibold text-ink-3">{t.code}</span>
        <span className="mt-1 block text-[13.5px] leading-snug font-semibold whitespace-normal text-ink">{t.title}</span>
        {t.client && <span className="mt-1 block text-xs text-ink-3">{t.client}</span>}
        <span className="mt-2 flex flex-wrap gap-1.5">
          <span className="print-label rounded-md bg-[rgb(16_36_31/0.05)] px-1.5 py-0.5 text-ink-2">{statusMeta[t.status]?.label ?? t.status}</span>
        </span>
      </span>
    </Link>
  );
}

function RichText({ text, me, index, tickets }: { text: string; me: string; index: Map<string, ChatPerson>; tickets: Map<string, Ticket> }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => {
        if (i % 2 === 0) return part;
        const body = part.slice(1);
        if (/^[A-Za-z]+-\d+$/.test(body)) {
          const t = tickets.get(body.toUpperCase());
          return t ? <TicketChip key={i} t={t} /> : <span key={i} title="You can't open this ticket: it may be private." className="inline-flex items-center gap-1 rounded-md border border-dashed border-sand-400 px-1 align-baseline font-mono text-[11.5px] font-semibold text-ink"><IconLock size={11} className="text-ink-3" aria-hidden="true" />{body.toUpperCase()}</span>;
        }
        if (body.toLowerCase() === "here") return <span key={i} className="rounded-[5px] bg-[#f1f2fa] px-1 font-semibold text-desk-dev">@here</span>;
        const p = index.get(body.toLowerCase());
        if (!p) return part;
        return (
          <span key={i} className={cn("rounded-[5px] px-1 font-semibold", p.id === me ? "bg-[#fbf0e4] text-[#8a3f06]" : "bg-forest-50 text-forest-800")} title={p.name}>
            @{firstName(p.name)}
          </span>
        );
      })}
    </>
  );
}

function Dot({ on }: { on: boolean }) {
  return <span aria-hidden="true" className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-forest-950", on ? "bg-ok" : "bg-forest-600")} />;
}

function Typing({ names }: { names: string[] }) {
  if (!names.length) return <div className="h-6" />;
  return (
    <div className="flex h-6 items-center gap-2 px-6 text-[12.5px] text-ink-3" aria-live="polite">
      <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="typing-dot size-1.5 rounded-full bg-ink-3" style={{ ["--i" as string]: i }} />
        ))}
      </span>
      {names.length === 1 ? `${names[0]} is typing…` : `${names.slice(0, 2).join(" and ")} are typing…`}
    </div>
  );
}

function EmojiGrid({ onPick, className }: { onPick: (e: string) => void; className?: string }) {
  return (
    <div className={cn("[animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both] grid w-[304px] grid-cols-8 gap-0.5 rounded-2xl bg-paper/95 p-2 shadow-[0_0_0_1px_rgb(16_36_31/0.08),0_22px_44px_-18px_rgba(10,33,28,0.5)] backdrop-blur-md", className)} role="listbox" aria-label="Emoji">
      {EMOJIS.map((e) => (
        <button key={e} type="button" role="option" aria-selected={false} onClick={() => onPick(e)} className="grid size-8 place-items-center rounded-lg text-[18px] transition-transform hover:scale-125 hover:bg-[rgb(16_36_31/0.05)]">
          {e}
        </button>
      ))}
    </div>
  );
}

/* ── One message ──────────────────────────────────────────── */

function MessageRow({
  m,
  grouped,
  fresh,
  me,
  people,
  index,
  tickets,
  reactions,
  urls,
  replied,
  readOnly,
  onReply,
  onEdit,
  onReact,
  onJump,
  onOpen,
  onAddToTicket,
}: {
  m: ChatMessage;
  grouped: boolean;
  fresh: boolean;
  me: string;
  people: Map<string, ChatPerson>;
  index: Map<string, ChatPerson>;
  tickets: Map<string, Ticket>;
  reactions: ChatReaction[];
  urls: Record<string, string>;
  replied: ChatMessage | null | undefined;
  readOnly: boolean;
  onReply: () => void;
  onEdit: () => void;
  onReact: (emoji: string, on: boolean) => void;
  onJump: (id: string) => void;
  onOpen: (items: Viewable[], index: number) => void;
  /** Put this message's photos and voice notes (or one of them) on a ticket. */
  onAddToTicket?: (files: ChatFile[]) => void;
}) {
  const [more, setMore] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const author = m.author ? people.get(m.author) : undefined;
  const deleted = Boolean(m.deletedAt);
  const kit = kitFor(m.author ?? "nobody");

  const mine = m.author === me;
  if (m.kind === "command") {
    return (
      <div id={`m-${m.id}`} className={cn("flex px-6 py-1.5", mine ? "justify-end" : "justify-start", fresh && "msg-in")}>
        <div className={cn("flex max-w-[min(640px,85%)] items-center gap-2.5 rounded-2xl bg-paper/70 py-1.5 pr-3 pl-1.5 text-[13px] text-ink-3 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.07)]", mine && "flex-row-reverse pr-1.5 pl-3")}>
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-forest-50 text-forest-700" aria-hidden="true">
            <IconTerminal size={14} />
          </span>
          <span className="min-w-0">
            <b className="font-semibold text-ink-2">{mine ? "You" : author ? firstName(author.name) : "Someone"}</b> <RichText text={m.body} me={me} index={index} tickets={tickets} />
          </span>
          <span className="shrink-0 font-mono text-[10.5px]">{clockOf(m.createdAt)}</span>
        </div>
      </div>
    );
  }

  return (
    <div id={`m-${m.id}`} className={cn("group/msg relative flex gap-3 px-6 transition-colors hover:bg-[rgb(16_36_31/0.025)]", mine && "flex-row-reverse", grouped ? "pt-1" : "pt-3", fresh && "msg-in")} onMouseLeave={() => (setMore(false), setConfirm(false))}>
      {!mine && <div className="w-9 shrink-0">{!grouped && m.author && <Avatar id={m.author} size={36} />}</div>}
      <div className={cn("flex min-w-0 max-w-[min(640px,78%)] flex-col pb-1", mine ? "items-end" : "items-start")}>
        {!grouped && (
          <p className={cn("mb-1 flex items-baseline gap-2", mine && "flex-row-reverse")}>
            {!mine && <span className="text-[14px] font-bold text-ink">{author?.name ?? "Someone"}</span>}
            {!mine && author?.title && <span className="hidden text-[11.5px] text-ink-3 sm:inline">{author.title}</span>}
            <span className="font-mono text-[10.5px] text-ink-3">{clockOf(m.createdAt)}</span>
          </p>
        )}
        {/* The bubble: yours in your kit, everyone else's on frosted paper; rounded, a tighter corner where it starts */}
        <div
          className={cn("relative max-w-full rounded-[20px]", !grouped && (mine ? "rounded-tr-md" : "rounded-tl-md"), deleted ? "border border-dashed border-sand-400 bg-transparent" : mine ? "shadow-[0_10px_22px_-16px_rgb(16_36_31/0.55)]" : "bg-paper/90 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.07),0_8px_18px_-14px_rgb(16_36_31/0.4)]")}
          style={!deleted && mine ? { background: `linear-gradient(160deg, color-mix(in oklab, ${kit.bg} 88%, white), ${kit.bg})`, color: kit.fg } : undefined}
        >
          <div className={cn(m.files.some((x) => x.kind !== "audio") && !m.body ? "p-1" : "px-3.5 py-2")}>
            {m.replyTo && (
              <button type="button" onClick={() => m.replyTo && onJump(m.replyTo)} className={cn("mb-1.5 flex max-w-[480px] items-center gap-2 rounded-xl border-l-[3px] px-2.5 py-1 text-left text-[12.5px]", mine ? "bg-black/15 hover:bg-black/20" : "bg-[rgb(16_36_31/0.05)] text-ink-3 hover:bg-[rgb(16_36_31/0.08)]")} style={{ borderColor: replied?.author ? (mine ? kit.fg : kitFor(replied.author).bg) : "var(--color-sand-400)" }}>
                <span className={cn("shrink-0 font-semibold", !mine && "text-ink-2")}>{replied?.author ? (replied.author === me ? "You" : firstName(people.get(replied.author)?.name ?? "")) : ""}</span>
                <span className="truncate opacity-85">{replied ? (replied.deletedAt ? "Message deleted" : replied.body || (replied.files[0]?.kind === "audio" ? "Voice note" : replied.files.length ? "Attachment" : "")) : "Earlier message"}</span>
              </button>
            )}
            {deleted ? (
              <p className="text-[14px] text-ink-3 italic">Message deleted</p>
            ) : (
              <>
                {m.files.length > 0 && <Attachments files={m.files} urls={urls} onOpen={onOpen} mine={mine} onAddToTicket={onAddToTicket ? (f) => onAddToTicket([f]) : undefined} />}
                {m.body && (
                  <p className={cn("text-[14.5px] leading-relaxed break-words whitespace-pre-wrap", !mine && "text-ink", m.files.length > 0 && "px-2.5 pt-1.5 pb-1")}>
                    <RichText text={m.body} me={me} index={index} tickets={tickets} />
                    {m.editedAt && <span className="ml-1.5 text-[11px] opacity-70">(edited)</span>}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        {reactions.length > 0 && (
          <div className={cn("mt-1.5 flex flex-wrap gap-1", mine && "justify-end")}>
            {reactions.map((r) => {
              const on = r.users.includes(me);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onReact(r.emoji, !on)}
                  title={r.users.map((u) => people.get(u)?.name ?? "Someone").join(", ")}
                  className={cn("pop-in flex h-7 items-center gap-1.5 rounded-lg px-2 text-[13px] transition-[box-shadow,background-color]", on ? "bg-forest-50 text-forest-800 shadow-[inset_0_0_0_1.5px_var(--color-forest-700)]" : "bg-paper/85 text-ink-2 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)] hover:shadow-[inset_0_0_0_1px_rgb(16_36_31/0.2)]")}
                >
                  <span>{r.emoji}</span>
                  <span className="font-mono text-[11px]">{r.users.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Hover actions */}
      {!readOnly && !deleted && (
        <div className={cn("absolute -top-4 z-10 hidden items-stretch overflow-visible rounded-xl bg-paper/95 p-0.5 shadow-[0_0_0_1px_rgb(16_36_31/0.08),0_12px_26px_-12px_rgba(10,33,28,0.5)] backdrop-blur-md group-hover/msg:flex focus-within:flex", mine ? "left-6" : "right-6")}>
          {QUICK_REACTIONS.slice(0, 4).map((e) => (
            <button key={e} type="button" onClick={() => onReact(e, !reactions.find((r) => r.emoji === e)?.users.includes(me))} aria-label={`React ${e}`} className="grid size-8 place-items-center rounded-lg text-[16px] transition-transform hover:scale-125 hover:bg-[rgb(16_36_31/0.05)]">
              {e}
            </button>
          ))}
          <div className="relative">
            <button type="button" onClick={() => setMore((v) => !v)} aria-label="More reactions" className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-[rgb(16_36_31/0.05)] hover:text-ink">
              <IconPlus size={15} />
            </button>
            {more && <EmojiGrid className="absolute top-9 right-0 z-30" onPick={(e) => (onReact(e, !reactions.find((r) => r.emoji === e)?.users.includes(me)), setMore(false))} />}
          </div>
          <span className="my-1.5 w-px bg-[rgb(16_36_31/0.1)]" />
          {onAddToTicket && ticketable(m.files).length > 0 && (
            <button type="button" onClick={() => onAddToTicket(m.files)} title="Put these on a ticket" className="flex items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-forest-700 hover:bg-forest-50">
              <IconTicket size={14} />
              Add to ticket
            </button>
          )}
          <button type="button" onClick={onReply} className="rounded-lg px-2.5 text-[12px] font-semibold text-ink-2 hover:bg-[rgb(16_36_31/0.05)]">
            Reply
          </button>
          {mine && m.body && (
            <button type="button" onClick={onEdit} className="rounded-lg px-2.5 text-[12px] font-semibold text-ink-2 hover:bg-[rgb(16_36_31/0.05)]">
              Edit
            </button>
          )}
          {mine &&
            (confirm ? (
              <button type="button" onClick={() => void deleteMessageNow(m.id)} className="rounded-lg bg-breach px-2.5 text-[12px] font-semibold text-paper">
                Delete?
              </button>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} className="rounded-lg px-2.5 text-[12px] font-semibold text-breach hover:bg-[#fbe9e6]">
                Delete
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

// Deleting goes straight to the database; Realtime brings the change back to every screen.
const deleteMessageNow = (id: string) => deleteMessage(createClient(), id);

/* ── The app ──────────────────────────────────────────────── */

export function ChatApp({ me, orgId, orgName, readOnly = false }: { me: string; orgId: string; orgName: string; readOnly?: boolean }) {
  const sb = useMemo(() => createClient(), []);
  const livePeople = usePeople();
  const { tickets: liveTickets } = useLive();
  const params = useSearchParams();

  const people = useMemo(() => Object.values(livePeople).filter((p) => UUID.test(p.id)).map((p) => ({ id: p.id, name: p.name, title: p.role || null }) satisfies ChatPerson), [livePeople]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const index = useMemo(() => nameIndex(people), [people]);
  const tickets = useMemo(() => new Map(liveTickets.map((t) => [t.code, t])), [liveTickets]);

  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [active, setActive] = useState<string | null>(params.get("c"));
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({});
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [reactions, setReactions] = useState<Record<string, ChatReaction[]>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [transcripts, setTranscripts] = useState<Record<string, ChatTranscript>>({});
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [typing, setTyping] = useState<Record<string, Record<string, number>>>({});
  const [lightbox, setLightbox] = useState<{ items: Viewable[]; index: number } | null>(null);
  const [showRail, setShowRail] = useState(true);
  const [newDm, setNewDm] = useState(false);
  const [railQuery, setRailQuery] = useState("");

  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [below, setBelow] = useState(0);
  const presence = useRef<ReturnType<typeof sb.channel> | null>(null);

  const channel = channels.find((c) => c.id === active) ?? null;
  const list = useMemo(() => (active ? (messages[active] ?? []) : []), [active, messages]);
  // Messages grouped by day, so each day's label sticks only while that day is on screen.
  const days = useMemo(() => {
    const out: { label: string; items: ChatMessage[] }[] = [];
    for (const m of list) {
      const label = dayLabel(m.createdAt);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(m);
      else out.push({ label, items: [m] });
    }
    return out;
  }, [list]);

  /* Loading */
  const refreshChannels = useCallback(async () => {
    const cs = await loadChannels(sb, orgId, me, people);
    setChannels(cs);
    setActive((cur) => cur ?? cs.find((c) => c.name === "general")?.id ?? cs[0]?.id ?? null);
  }, [sb, orgId, me, people]);

  const sign = useCallback(
    async (ms: ChatMessage[]) => {
      const paths = ms.flatMap((m) => m.files.map((f) => f.path));
      if (!paths.length) return;
      const got = await signFiles(sb, paths);
      setUrls((u) => ({ ...u, ...got }));
    },
    [sb],
  );

  useEffect(() => {
    if (!people.length) return;
    const t = window.setTimeout(() => void refreshChannels(), 0);
    return () => window.clearTimeout(t);
  }, [people.length, refreshChannels]);

  // Open a conversation: its latest messages, their reactions and files; mark it read.
  useEffect(() => {
    if (!active) return;
    let live = true;
    const url = new URL(window.location.href);
    url.searchParams.set("c", active);
    window.history.replaceState(null, "", url);
    void loadMessages(sb, active).then(async (ms) => {
      if (!live) return;
      setChannels((cs) => cs.map((c) => (c.id === active ? { ...c, unread: 0 } : c)));
      setMessages((all) => ({ ...all, [active]: ms }));
      setMore((m) => ({ ...m, [active]: ms.length >= 60 }));
      const [rx, tx] = await Promise.all([loadReactions(sb, ms.map((m) => m.id)), loadTranscripts(sb, ms.filter((m) => m.files.some((f) => f.kind === "audio")).map((m) => m.id))]);
      if (live) setReactions((r) => ({ ...r, ...rx }));
      if (live) setTranscripts((t) => ({ ...t, ...tx }));
      void sign(ms);
      atBottom.current = true;
      requestAnimationFrame(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight }));
    });
    if (!readOnly) void markRead(sb, active);
    return () => {
      live = false;
    };
  }, [active, sb, sign, readOnly]);

  const loadEarlier = async () => {
    if (!active || !list.length) return;
    const el = scroller.current;
    const before = el?.scrollHeight ?? 0;
    const older = await loadMessages(sb, active, list[0]!.createdAt);
    setMessages((all) => ({ ...all, [active]: [...older, ...(all[active] ?? [])] }));
    setMore((m) => ({ ...m, [active]: older.length >= 60 }));
    const [rx, tx] = await Promise.all([loadReactions(sb, older.map((m) => m.id)), loadTranscripts(sb, older.filter((m) => m.files.some((f) => f.kind === "audio")).map((m) => m.id))]);
    setReactions((r) => ({ ...r, ...rx }));
    setTranscripts((t) => ({ ...t, ...tx }));
    void sign(older);
    requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - before));
  };

  /* Live: messages, edits, reactions (as message updates), new conversations, presence and typing */
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const filter = `org_id=eq.${orgId}`;
    const ch = sb
      .channel(`chat-live:${orgId}:${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter }, (p) => {
        const m = messageFromRow(p.new);
        setMessages((all) => (all[m.channelId] ? (all[m.channelId]!.some((x) => x.id === m.id) ? all : { ...all, [m.channelId]: [...all[m.channelId]!, m] }) : all));
        setFresh((f) => new Set(f).add(m.id));
        void sign([m]);
        const here = activeRef.current === m.channelId && document.visibilityState === "visible";
        setChannels((cs) => cs.map((c) => (c.id === m.channelId ? { ...c, lastAt: m.createdAt, unread: here || m.author === me ? c.unread : c.unread + 1 } : c)));
        if (here && !readOnly) void markRead(sb, m.channelId);
        if (here && !atBottom.current && m.author !== me) setBelow((n) => n + 1);
        setTyping((t) => {
          const room = { ...(t[m.channelId] ?? {}) };
          if (m.author) delete room[m.author];
          return { ...t, [m.channelId]: room };
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages", filter }, (p) => {
        const m = messageFromRow(p.new);
        setMessages((all) => (all[m.channelId] ? { ...all, [m.channelId]: all[m.channelId]!.map((x) => (x.id === m.id ? m : x)) } : all));
        void loadReactions(sb, [m.id]).then((rx) => setReactions((r) => ({ ...r, ...rx })));
        // A transcript also arrives as a message update.
        if (m.files.some((f) => f.kind === "audio")) void loadTranscripts(sb, [m.id]).then((tx) => setTranscripts((t) => ({ ...t, ...tx })));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_channels", filter }, () => void refreshChannels())
      .subscribe();
    return () => void sb.removeChannel(ch);
  }, [sb, orgId, me, readOnly, sign, refreshChannels]);

  useEffect(() => {
    const ch = sb.channel(`chat-presence:${orgId}`, { config: { presence: { key: me } } });
    ch.on("presence", { event: "sync" }, () => setOnline(new Set(Object.keys(ch.presenceState()))))
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const { id, channel: c } = payload as { id: string; channel: string };
        if (id === me) return;
        setTyping((t) => ({ ...t, [c]: { ...(t[c] ?? {}), [id]: Date.now() } }));
      })
      .subscribe((s) => {
        if (s === "SUBSCRIBED" && !readOnly) void ch.track({ at: Date.now() });
      });
    presence.current = ch;
    const sweep = window.setInterval(() => setTyping((t) => Object.fromEntries(Object.entries(t).map(([c, room]) => [c, Object.fromEntries(Object.entries(room).filter(([, at]) => Date.now() - at < 4000))]))), 1500);
    return () => {
      window.clearInterval(sweep);
      presence.current = null;
      void sb.removeChannel(ch);
    };
  }, [sb, orgId, me, readOnly]);

  // Follow new messages when you're at the bottom.
  useEffect(() => {
    if (atBottom.current) requestAnimationFrame(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }));
  }, [list.length]);

  /* Writing */
  const [draft, setDraft] = useState("");
  const [enterSends, setEnterSends] = useState(true);
  useEffect(() => {
    void sb
      .from("user_preferences")
      .select("prefs")
      .eq("user_id", me)
      .maybeSingle()
      .then(({ data }) => setEnterSends((data?.prefs as { chatEnter?: string } | undefined)?.chatEnter !== "newline"));
  }, [sb, me]);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [ticketPicker, setTicketPicker] = useState(false);
  const [peek, setPeek] = useState<Ticket | null>(null);
  const closePeek = () => setPeek(null);
  // Photos and voice notes on their way to a ticket: which, and the tickets mentioned around them.
  const [adding, setAdding] = useState<{ files: ChatFile[]; suggested: string[] } | null>(null);
  const mentionedNear = (id: string) => {
    const i = list.findIndex((x) => x.id === id);
    const order = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -8, 8, -10, 10].map((d) => list[i + d]).filter((x): x is ChatMessage => Boolean(x));
    const codes: string[] = [];
    for (const x of order) for (const hit of x.body.matchAll(/@([A-Za-z]+-\d+)/g)) if (!codes.includes(hit[1]!.toUpperCase())) codes.push(hit[1]!.toUpperCase());
    return codes.filter((c) => tickets.has(c)).slice(0, 3);
  };
  const closeTicketPicker = () => setTicketPicker(false);
  const [drag, setDrag] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);

  const say = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((n) => (n === text ? null : n)), 4500);
  };

  const addFiles = (files: File[]) => {
    if (!active || readOnly) return;
    const room = LIMITS.files - pending.length;
    for (const file of files.slice(0, room)) {
      const why = refuse(file);
      if (why) {
        say(why);
        continue;
      }
      const id = crypto.randomUUID();
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
      setPending((p) => [...p, { id, file, preview, state: "uploading" }]);
      uploadChatFile(sb, { orgId, channelId: active, me }, file)
        .then((done) => setPending((p) => p.map((x) => (x.id === id ? { ...x, state: "ready", done } : x))))
        .catch((e: Error) => setPending((p) => p.map((x) => (x.id === id ? { ...x, state: "failed", error: e.message } : x))));
    }
    if (files.length > room) say(`Up to ${LIMITS.files} files in one message.`);
  };

  const append = (m: ChatMessage) => {
    setMessages((all) => ({ ...all, [m.channelId]: (all[m.channelId] ?? []).some((x) => x.id === m.id) ? all[m.channelId]! : [...(all[m.channelId] ?? []), m] }));
    void sign([m]);
    atBottom.current = true;
  };

  const recorder = useRecorder(async (r: Recording) => {
    if (!active) return;
    setSending(true);
    try {
      const ext = r.mime.includes("mp4") ? "m4a" : "webm";
      const file = new File([r.blob], `voice-note.${ext}`, { type: r.mime });
      const done = await uploadChatFile(sb, { orgId, channelId: active, me }, file, { duration_ms: r.ms });
      const res = await sendMessage(sb, { orgId, channelId: active, body: "", files: [done], replyTo: replyTo?.id });
      if ("error" in res) say(res.error);
      else {
        append(res.message);
        setReplyTo(null);
      }
    } catch (e) {
      say((e as Error).message);
    }
    setSending(false);
  });

  const send = async () => {
    if (!active || !channel || readOnly || sending) return;
    const text = draft.trim();
    if (editing) {
      if (!text) return;
      setSending(true);
      const err = await editMessage(sb, editing.id, text);
      setSending(false);
      if (err) return say(err);
      setEditing(null);
      setDraft("");
      return;
    }
    if (pending.some((p) => p.state === "uploading")) return say("Hang on, still uploading.");
    const files = pending.filter((p) => p.state === "ready").map((p) => p.done!);
    if (!text && !files.length) return;

    // Commands
    if (text.startsWith("/") && !files.length) {
      const cmd = parseCommand(text, index);
      if (cmd) {
        setSending(true);
        const r = await runCommand(sb, { orgId, channel, people }, cmd);
        if (r.error) {
          setSending(false);
          return say(r.error);
        }
        if (r.open) {
          setActive(r.open);
          await refreshChannels();
        }
        if (r.post) {
          const res = await sendMessage(sb, { orgId, channelId: active, body: r.post, kind: "command" });
          if (!("error" in res)) append(res.message);
        }
        setSending(false);
        setDraft("");
        return;
      }
    }

    setSending(true);
    const res = await sendMessage(sb, { orgId, channelId: active, body: text, replyTo: replyTo?.id, files });
    setSending(false);
    if ("error" in res) return say(res.error);
    append(res.message);
    setDraft("");
    setReplyTo(null);
    pending.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
    setPending([]);
    box.current?.focus();
  };

  const react = async (id: string, emojiChar: string, on: boolean) => {
    // Shown at once, then confirmed by the database (Realtime brings the truth back).
    setReactions((r) => {
      const list2 = [...(r[id] ?? [])].map((x) => ({ ...x, users: [...x.users] }));
      const e = list2.find((x) => x.emoji === emojiChar);
      if (on) {
        if (e) e.users = [...new Set([...e.users, me])];
        else list2.push({ emoji: emojiChar, users: [me] });
      } else if (e) e.users = e.users.filter((u) => u !== me);
      return { ...r, [id]: list2.filter((x) => x.users.length) };
    });
    const err = await toggleReaction(sb, id, emojiChar, me, on);
    if (err) say(err);
  };

  const jump = async (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("msg-in");
      void el.offsetWidth;
      el.classList.add("msg-in");
    } else {
      const m = await loadMessage(sb, id);
      if (m) say(`That's from ${dayLabel(m.createdAt).toLowerCase()} at ${clockOf(m.createdAt)}. Load earlier messages to see it.`);
    }
  };

  const startDm = async (other: string) => {
    const id = await openDm(sb, orgId, other);
    setNewDm(false);
    if (id) {
      await refreshChannels();
      setActive(id);
      setShowRail(false);
    }
  };

  const onType = (value: string, pos: number) => {
    // A # starting a word opens "Mention a ticket" (4 tickets, then search); the # isn't kept.
    if (value.length === draft.length + 1 && value[pos - 1] === "#" && (pos === 1 || /\s/.test(value[pos - 2]!))) {
      setCaret(pos - 1);
      setEmoji(false);
      setTicketPicker(true);
      return;
    }
    setDraft(value);
    setCaret(pos);
    setPick(0);
    if (!active || readOnly) return;
    if (Date.now() - lastTyping.current > 2000 && value.trim()) {
      lastTyping.current = Date.now();
      void presence.current?.send({ type: "broadcast", event: "typing", payload: { id: me, channel: active } });
    }
  };

  /* Suggestions: @ people and tickets, / commands */
  const suggestions = useMemo((): Suggestion[] => {
    const upto = draft.slice(0, caret);
    if (/^\/\w*$/.test(upto)) {
      const q = upto.slice(1).toLowerCase();
      return COMMANDS.filter((c) => c.name.startsWith(q)).map((c) => ({ key: c.name, insert: `/${c.name} `, label: <span className="font-mono text-[13px] text-ink">/{c.name}</span>, hint: `${c.hint} · ${c.usage}` }));
    }
    // # for tickets: #1036, #router, or just # for yours.
    const hash = upto.match(/(?:^|\s)#([\w-]*)$/);
    if (hash) {
      return pickTickets(liveTickets, hash[1]!, ticketLike(me), hash[1] ? 5 : 4).map((t) => ({ key: t.id, insert: `@${t.code} `, label: <TicketRow t={t} me={me} /> }));
    }
    const at = upto.match(/@([\w-]*)$/);
    if (!at) return [];
    const q = at[1]!.toLowerCase();
    const ps = people
      .filter((p) => p.id !== me && (p.name.toLowerCase().includes(q) || (p.title ?? "").toLowerCase().includes(q)))
      .slice(0, 6)
      .map((p) => ({ key: p.id, insert: `${mentionFor(p, people)} `, label: (
        <span className="flex items-center gap-2.5">
          <Avatar id={p.id} size={24} />
          <span className="font-semibold text-ink">{p.name}</span>
        </span>
      ), hint: p.title ?? undefined }));
    const ts = q.length >= 1 && /^(s|sn|sng|sng-\d*|\d+)$/.test(q)
      ? pickTickets(liveTickets, q.replace(/^s(ng?)?-?$/, ""), ticketLike(me), 5).map((t) => ({ key: t.id, insert: `@${t.code} `, label: <TicketRow t={t} me={me} /> }))
      : [];
    const here = "here".startsWith(q) ? [{ key: "here", insert: "@here ", label: <span className="font-semibold text-desk-dev">@here</span>, hint: "Everyone in this conversation" }] : [];
    return [...ps, ...ts, ...here];
  }, [draft, caret, people, me, liveTickets]);

  const applySuggestion = (s: Suggestion) => {
    const upto = draft.slice(0, caret);
    const start = upto.startsWith("/") && !upto.includes(" ") ? 0 : Math.max(upto.lastIndexOf("@"), upto.lastIndexOf("#"));
    const next = draft.slice(0, start) + s.insert + draft.slice(caret);
    setDraft(next);
    const pos = start + s.insert.length;
    setCaret(pos);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos, pos);
    });
  };

  /** From the ticket picker: @SNG-1036 at the caret, with a space either side. */
  const insertTicket = (t: Ticket) => {
    const before = draft.slice(0, caret);
    const chip = `${before && !/\s$/.test(before) ? " " : ""}@${t.code} `;
    const next = before + chip + draft.slice(caret);
    const pos = before.length + chip.length;
    setDraft(next);
    setCaret(pos);
    setTicketPicker(false);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos, pos);
    });
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setPick((p) => (p + (e.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        applySuggestion(suggestions[pick] ?? suggestions[0]!);
        return;
      }
    }
    if (e.key === "Escape") {
      setReplyTo(null);
      setEditing((ed) => (ed ? (setDraft(""), null) : null));
    }
    if (e.key === "ArrowUp" && !draft) {
      const last = [...list].reverse().find((m) => m.author === me && m.kind === "text" && !m.deletedAt && m.body);
      if (last) {
        e.preventDefault();
        setEditing(last);
        setDraft(last.body);
      }
    }
    // Settings → Preferences → Enter in chat: Enter sends (Shift+Enter new line), or Ctrl/⌘+Enter sends.
    if (e.key === "Enter" && (enterSends ? !e.shiftKey && !e.ctrlKey && !e.metaKey : e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void send();
    }
  };

  // The box grows with what you write.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(200, el.scrollHeight)}px`;
  }, [draft]);

  /* Rail */
  const q = railQuery.trim().toLowerCase();
  const rooms = channels.filter((c) => c.kind === "channel" && (!q || c.name.includes(q))).sort((a, b) => (CHANNEL_ORDER.indexOf(a.name) + 1 || 99) - (CHANNEL_ORDER.indexOf(b.name) + 1 || 99) || a.name.localeCompare(b.name));
  const dms = channels.filter((c) => c.kind === "dm" && (!q || c.name.toLowerCase().includes(q))).sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
  const typingHere = active ? Object.keys(typing[active] ?? {}).map((id) => firstName(byId.get(id)?.name ?? "Someone")) : [];
  const other = channel?.other ? byId.get(channel.other) : undefined;

  const transcriptsApi: TranscriptsApi = {
    get: (path) => transcripts[path],
    canAsk: !readOnly,
    request: async (path) => {
      const r = await requestTranscript(path);
      if ("error" in r) return r.error;
      setTranscripts((t) => ({ ...t, [path]: r.transcript }));
      return null;
    },
  };

  const open = (id: string) => {
    setActive(id);
    setShowRail(false);
    setReplyTo(null);
    setEditing(null);
    setBelow(0);
  };

  return (
    <TranscriptsContext.Provider value={transcriptsApi}>
    <TicketPeekContext.Provider value={setPeek}>
    <div className="-mb-24 flex h-[calc(100dvh-8.5rem)] gap-3 lg:-mb-8 lg:h-[calc(100dvh-128px)]">
      {/* ── Rail ── */}
      <aside className={cn("glass-dark w-full shrink-0 flex-col overflow-hidden rounded-[26px] text-paper md:flex md:w-[292px]", showRail ? "flex" : "hidden")} aria-label="Conversations">
        <div className="flex items-center gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <p className="print-label text-sand-400">Chat</p>
            <p className="truncate font-display text-[21px] leading-tight">{orgName}</p>
          </div>
          {!readOnly && (
            <button type="button" onClick={() => setNewDm(true)} aria-label="New direct message" title="New direct message" className="grid size-9 place-items-center rounded-full bg-sand-300 text-forest-950 transition-[background-color,transform] duration-300 hover:rotate-90 hover:bg-sand-200">
              <IconPlus size={17} />
            </button>
          )}
        </div>
        <label className="mx-4 mb-2 flex h-10 items-center gap-2 rounded-xl bg-paper/10 px-3 shadow-[inset_0_0_0_1px_rgb(255_253_249/0.08)] transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_rgb(255_253_249/0.4)]">
          <IconSearch size={15} className="text-on-dark/50" />
          <input value={railQuery} onChange={(e) => setRailQuery(e.target.value)} placeholder="Find a conversation" className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-paper outline-none placeholder:text-on-dark/45" />
        </label>
        <nav className="stage-scroll-dark min-h-0 flex-1 px-2.5 pb-4">
          <p className="px-3 pt-3 pb-1.5 text-[11px] font-semibold tracking-[0.14em] text-on-dark/45 uppercase">Channels</p>
          {rooms.map((c) => (
            <button key={c.id} type="button" onClick={() => open(c.id)} aria-current={c.id === active ? "page" : undefined} className={cn("mb-0.5 flex h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-[14px] transition-colors", c.id === active ? "bg-paper/15 text-paper shadow-[inset_0_0_0_1px_rgb(255_253_249/0.12)]" : c.unread ? "font-semibold text-paper hover:bg-paper/10" : "text-sand-200/80 hover:bg-paper/10 hover:text-paper")}>
              <IconHash size={15} className={c.id === active ? "text-sand-300" : "text-on-dark/40"} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {c.unread > 0 && c.id !== active && <span className="pop-in grid h-5 min-w-5 place-items-center rounded-md bg-sand-300 px-1 font-mono text-[10.5px] font-semibold text-forest-950">{c.unread > 99 ? "99+" : c.unread}</span>}
            </button>
          ))}
          {!readOnly && (
            <>
              <p className="flex items-center px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-[0.14em] text-on-dark/45 uppercase">
                <span className="flex-1">Direct messages</span>
              </p>
              {dms.map((c) => (
                <button key={c.id} type="button" onClick={() => open(c.id)} aria-current={c.id === active ? "page" : undefined} className={cn("mb-0.5 flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[14px] transition-colors", c.id === active ? "bg-paper/15 text-paper shadow-[inset_0_0_0_1px_rgb(255_253_249/0.12)]" : c.unread ? "font-semibold text-paper hover:bg-paper/10" : "text-sand-200/80 hover:bg-paper/10 hover:text-paper")}>
                  {c.other && (
                    <span className="relative">
                      <Avatar id={c.other} size={26} />
                      <Dot on={online.has(c.other)} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {c.unread > 0 && c.id !== active && <span className="pop-in grid h-5 min-w-5 place-items-center rounded-md bg-sand-300 px-1 font-mono text-[10.5px] font-semibold text-forest-950">{c.unread}</span>}
                </button>
              ))}
              <button type="button" onClick={() => setNewDm(true)} className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13.5px] text-on-dark/50 hover:bg-paper/10 hover:text-paper">
                <span className="grid size-[26px] place-items-center rounded-[30%] border border-dashed border-on-dark/30">
                  <IconPlus size={13} />
                </span>
                Message someone
              </button>
            </>
          )}
        </nav>
        {byId.get(me) && (
          <div className="flex items-center gap-2.5 border-t border-paper/10 px-4 py-3">
            <span className="relative">
              <Avatar id={me} size={30} />
              <Dot on />
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-sand-300">{byId.get(me)!.name}</span>
            <span className="text-[11px] font-semibold tracking-wide text-on-dark/45 uppercase">{online.size} online</span>
          </div>
        )}
      </aside>

      {/* ── Conversation ── */}
      <section
        className={cn("glass relative min-w-0 flex-1 flex-col overflow-hidden rounded-[26px] md:flex", showRail ? "hidden" : "flex")}
        onDragOver={(e: DragEvent) => {
          if (readOnly || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setDrag(false);
          addFiles([...e.dataTransfer.files]);
        }}
      >
        {channel ? (
          <>
            <header className="flex h-[68px] shrink-0 items-center gap-3 border-b border-[rgb(16_36_31/0.07)] px-4 sm:px-6">
              <button type="button" onClick={() => setShowRail(true)} aria-label="All conversations" className="grid size-9 place-items-center rounded-full bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] md:hidden">
                <IconArrowRight size={16} className="rotate-180" />
              </button>
              {channel.kind === "dm" && channel.other ? (
                <span className="relative">
                  <Avatar id={channel.other} size={38} />
                  <Dot on={online.has(channel.other)} />
                </span>
              ) : (
                <span className="grid size-[38px] place-items-center rounded-[12px] bg-forest-700 text-paper shadow-[0_8px_18px_-10px_var(--color-forest-700)]">
                  <IconHash size={18} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <h1 className="truncate font-display text-[22px] leading-tight text-ink">{channel.kind === "dm" ? channel.name : `#${channel.name}`}</h1>
                <p className="truncate text-[12.5px] text-ink-3">{channel.kind === "dm" ? `${other?.title ?? "Direct message"} · ${channel.other && online.has(channel.other) ? "online" : "offline"}` : (channel.topic ?? "")}</p>
              </div>
              {channel.kind === "channel" && (
                <div className="hidden items-center sm:flex" title={`${people.length} people`}>
                  {people.slice(0, 5).map((p, i) => (
                    <span key={p.id} className="rounded-[30%] ring-2 ring-paper/90" style={{ marginLeft: i ? -8 : 0 }}>
                      <Avatar id={p.id} size={28} />
                    </span>
                  ))}
                  <span className="ml-2 font-mono text-[11px] text-ink-3">{people.length}</span>
                </div>
              )}
            </header>

            <div
              ref={scroller}
              onScroll={(e) => {
                const el = e.currentTarget;
                atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                if (atBottom.current) setBelow(0);
              }}
              className="stage-scroll min-h-0 flex-1 pb-2"
            >
              {more[active!] ? (
                <div className="flex justify-center py-4">
                  <button type="button" onClick={() => void loadEarlier()} className="rounded-xl bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] px-4 py-1.5 text-[12.5px] font-semibold text-ink-2">
                    Load earlier messages
                  </button>
                </div>
              ) : (
                <div className="px-6 pt-10 pb-4">
                  <span className="grid size-14 place-items-center rounded-[18px] bg-forest-700 text-paper shadow-[0_14px_30px_-14px_var(--color-forest-700)]">{channel.kind === "dm" ? <IconAt size={24} /> : <IconHash size={24} />}</span>
                  <h2 className="mt-4 font-display text-[28px] leading-tight text-ink">{channel.kind === "dm" ? `You and ${channel.name}` : `Welcome to #${channel.name}`}</h2>
                  <p className="mt-1 max-w-lg text-[14px] text-ink-3">{channel.kind === "dm" ? "Only the two of you can read this conversation." : `${channel.topic ?? "A channel for everyone"}. Everyone at ${orgName} can read it.`}</p>
                </div>
              )}
              {days.map((day) => (
                <section key={day.label + day.items[0]!.id} aria-label={day.label}>
                  <div className="sticky top-0 z-[5] flex items-center gap-3 px-6 py-2">
                    <span className="h-px flex-1 bg-[rgb(16_36_31/0.08)]" />
                    <span className="rounded-lg bg-paper/90 px-2.5 py-0.5 font-mono text-[10.5px] tracking-wide text-ink-3 uppercase shadow-[0_0_0_1px_rgb(16_36_31/0.08),0_6px_14px_-10px_rgb(16_36_31/0.4)]">{day.label}</span>
                    <span className="h-px flex-1 bg-[rgb(16_36_31/0.08)]" />
                  </div>
                  {day.items.map((m, i) => {
                    const prev = day.items[i - 1];
                    const grouped = Boolean(prev && prev.author === m.author && prev.kind === "text" && m.kind === "text" && !m.replyTo && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_MS);
                    return (
                        <MessageRow
                        key={m.id}
                          m={m}
                          grouped={grouped}
                          fresh={fresh.has(m.id)}
                          me={me}
                          people={byId}
                          index={index}
                          tickets={tickets}
                          reactions={reactions[m.id] ?? []}
                          urls={urls}
                          replied={m.replyTo ? (list.find((x) => x.id === m.replyTo) ?? null) : undefined}
                          readOnly={readOnly}
                          onReply={() => (setReplyTo(m), setEditing(null), box.current?.focus())}
                          onEdit={() => (setEditing(m), setReplyTo(null), setDraft(m.body), box.current?.focus())}
                          onReact={(e, on) => void react(m.id, e, on)}
                          onJump={(id) => void jump(id)}
                          onOpen={(items, index) => setLightbox({ items, index })}
                          onAddToTicket={readOnly ? undefined : (files) => setAdding({ files, suggested: mentionedNear(m.id) })}
                        />
                    );
                  })}
                </section>
              ))}
            </div>

            {below > 0 && (
              <button type="button" onClick={() => (scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }), setBelow(0))} className="toast-in absolute right-6 bottom-36 z-10 flex items-center gap-2 rounded-xl bg-forest-800 px-3.5 py-2 text-[13px] font-semibold text-paper shadow-[0_14px_30px_-12px_rgb(10_33_28/0.7)]">
                <IconArrowDown size={15} /> {below} new
              </button>
            )}

            <Typing names={typingHere} />

            {/* ── Composer ── */}
            <div className="shrink-0 px-4 pb-4 sm:px-6">
              {notice && (
                <p role="alert" className="toast-in mb-2 rounded-xl bg-[#fbe9e6] px-3 py-2 text-[13px] text-breach">
                  {notice}
                </p>
              )}
              <div className={cn("relative rounded-[22px] bg-paper/90 transition-shadow duration-300", readOnly ? "shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)]" : "shadow-[inset_0_0_0_1px_rgb(16_36_31/0.12),0_14px_30px_-22px_rgb(16_36_31/0.5)] focus-within:shadow-[inset_0_0_0_2px_var(--color-forest-700),0_18px_36px_-22px_var(--color-forest-700)]")}>
                {(replyTo || editing) && (
                  <div className="flex items-center gap-3 rounded-t-[22px] border-b border-[rgb(16_36_31/0.07)] bg-[rgb(16_36_31/0.03)] px-3 py-2 text-[12.5px]">
                    <span className="h-7 w-[3px] rounded-full" style={{ background: replyTo?.author ? kitFor(replyTo.author).bg : "var(--color-forest-700)" }} />
                    <span className="min-w-0 flex-1 truncate text-ink-2">
                      {editing ? (
                        <b className="text-forest-800">Editing your message</b>
                      ) : (
                        <>
                          Replying to <b>{replyTo?.author ? firstName(byId.get(replyTo.author)?.name ?? "") : ""}</b> · {replyTo?.body || "attachment"}
                        </>
                      )}
                    </span>
                    <button type="button" onClick={() => (setReplyTo(null), editing && (setEditing(null), setDraft("")))} aria-label="Cancel" className="grid size-6 place-items-center rounded-md text-ink-3 hover:bg-[rgb(16_36_31/0.06)] hover:text-ink">
                      <IconClose size={14} />
                    </button>
                  </div>
                )}

                {pending.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto border-b border-[rgb(16_36_31/0.07)] p-2">
                    {pending.map((p) => (
                      <div key={p.id} className="pop-in relative size-20 shrink-0 overflow-hidden rounded-xl bg-sand-100 shadow-[0_0_0_1px_rgb(16_36_31/0.1)]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                        {p.preview ? <img src={p.preview} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center p-1 text-center text-[10.5px] text-ink-3">{p.file.type.startsWith("video") ? "Video" : "File"} · {sizeLabel(p.file.size)}</span>}
                        {p.state === "uploading" && <span className="absolute inset-x-0 bottom-0 h-1 animate-pulse bg-forest-700" />}
                        {p.state === "failed" && <span className="absolute inset-0 grid place-items-center bg-breach/85 p-1 text-center text-[10px] text-paper">{p.error ?? "Failed"}</span>}
                        <button type="button" onClick={() => setPending((ps) => ps.filter((x) => x.id !== p.id))} aria-label="Remove" className="absolute top-1 right-1 grid size-5 place-items-center rounded-md bg-forest-950/80 text-paper">
                          <IconClose size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {recorder.state === "recording" ? (
                  <div className="flex h-14 items-center gap-3 px-3">
                    <span className="size-2.5 animate-pulse rounded-full bg-breach motion-reduce:animate-none" aria-hidden="true" />
                    <span className="font-mono text-[13px] text-ink">
                      {Math.floor(recorder.ms / 60000)}:{String(Math.floor((recorder.ms % 60000) / 1000)).padStart(2, "0")}
                    </span>
                    <span className="flex h-8 flex-1 items-center gap-[3px]" aria-hidden="true">
                      {Array.from({ length: 28 }, (_, i) => (
                        <span key={i} className="w-[3px] flex-1 rounded-full bg-forest-700 transition-[height] duration-100" style={{ height: `${Math.max(12, Math.min(100, recorder.level * 100 * (0.6 + Math.abs(Math.sin(i * 1.7 + recorder.ms / 180)) * 0.6)))}%` }} />
                      ))}
                    </span>
                    <span className="hidden text-[12px] text-ink-3 sm:inline">up to 3:00</span>
                    <button type="button" onClick={recorder.cancel} className="h-9 rounded-xl bg-[rgb(16_36_31/0.05)] hover:bg-[rgb(16_36_31/0.09)] px-3 text-[13px] font-semibold text-ink-2">
                      Cancel
                    </button>
                    <button type="button" onClick={recorder.stop} className="flex h-9 items-center gap-1.5 rounded-xl bg-forest-700 px-3.5 text-[13px] font-semibold text-paper">
                      <IconSend size={15} /> Send
                    </button>
                  </div>
                ) : (
                  <div className="flex items-end gap-1 p-1.5">
                    <button type="button" disabled={readOnly} onClick={() => fileInput.current?.click()} aria-label="Attach photos or a video" title="Photos or a video (up to 25 MB)" className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-3 transition-colors hover:bg-[rgb(16_36_31/0.05)] hover:text-forest-700 disabled:opacity-40">
                      <IconCamera size={19} />
                    </button>
                    <button type="button" disabled={readOnly} onClick={() => setTicketPicker((v) => !v)} aria-label="Mention a ticket" aria-expanded={ticketPicker} title="Mention a ticket (or type #)" className={cn("grid size-10 shrink-0 place-items-center rounded-xl transition-colors hover:bg-[rgb(16_36_31/0.05)] hover:text-forest-700 disabled:opacity-40", ticketPicker ? "bg-forest-50 text-forest-700" : "text-ink-3")}>
                      <IconHash size={19} />
                    </button>
                    <input ref={fileInput} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ""))} />
                    <textarea
                      ref={box}
                      rows={1}
                      value={draft}
                      disabled={readOnly}
                      onChange={(e) => onType(e.target.value, e.target.selectionStart)}
                      onKeyDown={onKey}
                      onClick={(e) => setCaret(e.currentTarget.selectionStart)}
                      onPaste={(e: ClipboardEvent) => {
                        const files = [...e.clipboardData.files];
                        if (files.length) {
                          e.preventDefault();
                          addFiles(files);
                        }
                      }}
                      placeholder={readOnly ? "Read only: Snaglist support can't post here" : `Message ${channel.kind === "dm" ? channel.name : `#${channel.name}`} · @ someone · # a ticket · / commands`}
                      aria-label="Message"
                      className="max-h-[200px] min-h-10 flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[14.5px] leading-snug text-ink outline-none placeholder:text-ink-3"
                    />
                    <div className="relative">
                      <button type="button" disabled={readOnly} onClick={() => setEmoji((v) => !v)} aria-label="Emoji" className="grid size-10 place-items-center rounded-xl text-[18px] grayscale transition hover:bg-[rgb(16_36_31/0.05)] hover:grayscale-0 disabled:opacity-40">
                        🙂
                      </button>
                      {emoji && (
                        <EmojiGrid
                          className="absolute right-0 bottom-12 z-30"
                          onPick={(e) => {
                            const el = box.current;
                            const at = el?.selectionStart ?? draft.length;
                            const next = draft.slice(0, at) + e + draft.slice(at);
                            setDraft(next);
                            setEmoji(false);
                            requestAnimationFrame(() => (el?.focus(), el?.setSelectionRange(at + e.length, at + e.length)));
                          }}
                        />
                      )}
                    </div>
                    {draft.trim() || pending.length || editing ? (
                      <button type="button" onClick={() => void send()} disabled={readOnly || sending} aria-label={editing ? "Save" : "Send"} className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-700 text-paper shadow-[0_8px_18px_-10px_var(--color-forest-700)] transition-[background-color,transform] hover:-translate-y-px hover:bg-forest-800 disabled:opacity-50">
                        {editing ? <IconCheck size={18} /> : <IconSend size={18} />}
                      </button>
                    ) : (
                      <button type="button" disabled={readOnly || sending} onClick={() => void recorder.start()} aria-label="Record a voice note" title="Voice note (up to 3 minutes)" className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-700 text-paper shadow-[0_8px_18px_-10px_var(--color-forest-700)] transition-[background-color,transform] hover:-translate-y-px hover:bg-forest-800 disabled:opacity-50">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true">
                          <path d="M9 3.5h6v9.5H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7" />
                        </svg>
                      </button>
                    )}
                  </div>
                )}

                {ticketPicker && <TicketPicker tickets={liveTickets} me={me} onPick={insertTicket} onClose={closeTicketPicker} />}

                {/* @, # and / suggestions */}
                {suggestions.length > 0 && !ticketPicker && (
                  <ul role="listbox" className="stage-scroll [animation:rise_.24s_cubic-bezier(0.22,0.8,0.24,1)_both] absolute right-0 bottom-full left-0 z-30 mb-2 max-h-72 rounded-2xl bg-paper/95 p-1 shadow-[0_0_0_1px_rgb(16_36_31/0.08),0_-18px_40px_-20px_rgba(10,33,28,0.5)] backdrop-blur-md">
                    {suggestions.map((s, i) => (
                      <li key={s.key}>
                        <button type="button" role="option" aria-selected={i === pick} onMouseDown={(e) => e.preventDefault()} onClick={() => applySuggestion(s)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13.5px]", i === pick ? "bg-forest-700/10" : "hover:bg-[rgb(16_36_31/0.04)]")}>
                          <span className="min-w-0 flex-1">{s.label}</span>
                          {s.hint && <span className="truncate text-[12px] text-ink-3">{s.hint}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="mt-1.5 hidden text-[11.5px] text-ink-3 sm:block">
                {enterSends ? (<><b>Enter</b> to send · <b>Shift+Enter</b> new line</>) : (<><b>Ctrl+Enter</b> to send · <b>Enter</b> new line</>)} · <b>↑</b> edit your last · drop or paste photos · videos up to 25 MB · voice notes up to 3 min
                {recorder.state === "denied" && <span className="text-breach"> · The browser blocked the microphone.</span>}
              </p>
            </div>

            {drag && (
              <div className="pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-[22px] border-2 border-dashed border-forest-700 bg-forest-50/90">
                <p className="font-display text-[26px] text-forest-800">Drop to attach</p>
              </div>
            )}
          </>
        ) : (
          <div className="grid flex-1 place-items-center text-ink-3">Loading conversations…</div>
        )}
      </section>

      {/* New direct message */}
      {newDm && (
        <div role="dialog" aria-modal="true" aria-label="New direct message" className="fixed inset-0 z-[70] grid place-items-start justify-center bg-[rgb(7_24_20/0.42)] px-4 pt-[12vh] backdrop-blur-[8px] [animation:stage-veil-in_.3s_var(--ease-soft)_both]" onClick={() => setNewDm(false)}>
          <DmPicker people={people.filter((p) => p.id !== me)} online={online} onPick={(id) => void startDm(id)} onClose={() => setNewDm(false)} />
        </div>
      )}

      {lightbox && <Lightbox key={lightbox.items[lightbox.index]?.src} items={lightbox.items} start={lightbox.index} onClose={() => setLightbox(null)} />}
      {adding && (
        <AddToTicket
          sb={sb}
          orgId={orgId}
          me={me}
          files={adding.files}
          urls={urls}
          tickets={liveTickets}
          suggested={adding.suggested}
          onClose={() => setAdding(null)}
          onAdded={(t, what) => {
            // Everyone in the conversation sees where they went.
            if (!active) return;
            void sendMessage(sb, { orgId, channelId: active, body: `added ${what} to @${t.code}`, kind: "command" }).then((res) => {
              if (!("error" in res)) append(res.message);
            });
          }}
        />
      )}
      {peek && <TicketPeek ticket={tickets.get(peek.code) ?? peek} me={me} people={byId} onClose={closePeek} />}
    </div>
    </TicketPeekContext.Provider>
    </TranscriptsContext.Provider>
  );
}

function DmPicker({ people, online, onPick, onClose }: { people: ChatPerson[]; online: Set<string>; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const rows = people.filter((p) => !q || `${p.name} ${p.title ?? ""}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || a.name.localeCompare(b.name));
  return (
    <div onClick={(e) => e.stopPropagation()} className="glass w-full max-w-md overflow-hidden rounded-[26px] [animation:pop-in_.4s_var(--ease-soft)_both]">
      <div className="flex items-center px-5 pt-4 pb-3">
        <h2 className="flex-1 font-display text-[22px] text-ink">
          Message <em className="text-forest-700">someone</em>
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full text-ink-3 hover:bg-[rgb(16_36_31/0.06)] hover:text-ink">
          <IconClose size={15} />
        </button>
      </div>
      <label className="mx-4 flex h-11 items-center rounded-2xl bg-paper/85 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.12)] transition-shadow focus-within:shadow-[inset_0_0_0_2px_var(--color-forest-700)]">
        <IconSearch size={16} className="mx-3 text-forest-700" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or title" className="h-full flex-1 bg-transparent text-[14.5px] outline-none" />
      </label>
      <ul className="stage-scroll max-h-[50vh] p-4 pt-3">
        {rows.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p.id)} className="glass-inset lift mb-1.5 flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left">
              <span className="relative">
                <Avatar id={p.id} size={34} />
                <span aria-hidden="true" className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-paper", online.has(p.id) ? "bg-ok" : "bg-sand-300")} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] leading-snug font-semibold text-ink">{p.name}</span>
                <span className="block text-[12px] text-ink-3">{p.title ?? "No title"}</span>
              </span>
              <IconArrowRight size={15} className="text-ink-3" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

