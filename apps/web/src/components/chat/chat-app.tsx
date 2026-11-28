"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { commands, conversations as seedConversations, everyone, presenceOf, replies, seedMessages, type Conversation, type Message } from "@/lib/chat";
import { STAGES, devItems } from "@/lib/dev-board";
import { deskMeta, people, statusMeta, tickets } from "@/lib/mock-data";
import { prefersReducedMotion } from "@/lib/motion";
import { IconAt, IconBell, IconHash, IconPlus, IconSearch, IconSend } from "@/components/icons";
import { Avatar } from "@/components/ui/primitives";
import { slaView } from "@/components/tickets/sla";

/* ─────────────────────────────────────────────────────────────
   Chat: channels and direct messages for the whole organisation.
   @Firstname mentions a person, @SNG-1036 references a ticket (it
   becomes a live chip with a preview), @here pings everyone, and
   a message starting with / runs a command. Push notifications
   arrive with the phone app; this is the shared conversation.
   ───────────────────────────────────────────────────────────── */

type Ref = { code: string; title: string; status: string; href: string; client?: string; color: string; sla?: string };

const firstName = (id: string) => people[id]?.name.split(" ")[0] ?? id;
const byFirst = new Map(everyone.map((id) => [firstName(id).toLowerCase(), id]));
const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));

function lookupRef(code: string): Ref | undefined {
  const t = tickets.find((x) => x.code === code);
  if (t) {
    const sla = slaView(t);
    return { code, title: t.title, status: statusMeta[t.status].label, href: `/tickets?ticket=${code}`, client: t.client, color: deskMeta[t.desk].color, sla: sla.kind === "none" ? undefined : `${sla.label} · ${sla.detail}` };
  }
  const d = devItems.find((x) => x.code === code);
  if (d) return { code, title: d.title, status: STAGE_LABEL[d.stage] ?? d.stage, href: "/dev", client: d.client, color: deskMeta.dev.color };
  return undefined;
}

const allRefs = [...tickets.map((t) => t.code), ...devItems.map((d) => d.code)].filter((c, i, a) => a.indexOf(c) === i);
const TOKEN = /(@[A-Za-z]+-\d+|@[A-Za-z]+)/g;

function mentionsOf(text: string) {
  return [...text.matchAll(/@([A-Za-z]+)(?![-\w])/g)].map((x) => byFirst.get(x[1]!.toLowerCase())).filter((x): x is string => Boolean(x));
}

/* ── Rich text ─────────────────────────────────────────────── */

function RefChip({ r }: { r: Ref }) {
  return (
    <Link href={r.href} className="group/ref relative mx-0.5 inline-flex max-w-full items-center gap-1.5 border border-sand-300 bg-paper px-1.5 py-px align-baseline text-[12.5px] transition-colors hover:border-forest-700">
      <span className="size-1.5 shrink-0" style={{ background: r.color }} aria-hidden="true" />
      <span className="code-tag text-[11.5px] font-semibold text-ink">{r.code}</span>
      <span className="max-w-[22ch] truncate text-ink-2">{r.title}</span>
      {/* Preview card on hover */}
      <span className="pointer-events-none invisible absolute bottom-full left-0 z-30 mb-2 w-72 translate-y-1 bg-paper p-3 text-left opacity-0 shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_18px_36px_-12px_rgb(10_33_28/0.35)] transition-all duration-200 group-hover/ref:visible group-hover/ref:translate-y-0 group-hover/ref:opacity-100">
        <span className="code-tag block text-[11px] font-semibold text-ink-3">{r.code}</span>
        <span className="mt-1 block text-[13.5px] leading-snug font-semibold whitespace-normal text-ink">{r.title}</span>
        {r.client && <span className="mt-1 block text-xs text-ink-3">{r.client}</span>}
        <span className="mt-2 flex flex-wrap gap-1.5">
          <span className="print-label border border-sand-300 bg-sand-50 px-1.5 py-0.5 text-ink-2">{r.status}</span>
          {r.sla && <span className="print-label border border-sand-300 px-1.5 py-0.5 text-ink-2">{r.sla}</span>}
        </span>
      </span>
    </Link>
  );
}

function RichText({ text, meId }: { text: string; meId: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => {
        if (i % 2 === 0) return part;
        const body = part.slice(1);
        if (/^[A-Za-z]+-\d+$/.test(body)) {
          const ref = lookupRef(body.toUpperCase());
          return ref ? <RefChip key={i} r={ref} /> : <span key={i} className="code-tag border border-dashed border-sand-400 px-1 text-[11.5px] font-semibold text-ink">{body.toUpperCase()}</span>;
        }
        if (body.toLowerCase() === "here") return <span key={i} className="bg-[#f1f2fa] px-0.5 font-semibold text-desk-dev">@here</span>;
        const id = byFirst.get(body.toLowerCase());
        if (!id) return part;
        return (
          <span key={i} className={cn("px-0.5 font-semibold", id === meId ? "bg-[#fbf0e4] text-[#8a3f06]" : "bg-forest-50 text-forest-800")} title={people[id]?.name}>
            @{firstName(id)}
          </span>
        );
      })}
    </>
  );
}

/* ── People bits ───────────────────────────────────────────── */

const PRESENCE_DOT = { online: "bg-ok", busy: "bg-desk-field", away: "bg-sand-400", off: "bg-sand-300" } as const;

function PersonAvatar({ id, size = 32, ring = "ring-paper" }: { id: string; size?: number; ring?: string }) {
  const p = presenceOf(id);
  return (
    <span className="relative inline-block shrink-0" title={`${people[id]?.name} · ${p.label}`}>
      <Avatar id={id} size={size} />
      <span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 ring-2", PRESENCE_DOT[p.tone], ring)} aria-hidden="true" />
    </span>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot size-1.5 bg-ink-3" style={{ "--i": i } as CSSProperties} />
      ))}
    </span>
  );
}

/* ── The app ───────────────────────────────────────────────── */

type Suggestion = { key: string; insert: string; label: ReactNode; hint?: string; avatar?: string };

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

let seq = 0;
const nextId = () => `local-${++seq}`;

/** readOnly: Snaglist support during a support session can read, never post. */
export function ChatApp({ meId, readOnly = false }: { meId: string; readOnly?: boolean }) {
  const [convs, setConvs] = useState<Conversation[]>(seedConversations);
  const [messages, setMessages] = useState<Record<string, Message[]>>(seedMessages);
  const [activeId, setActiveId] = useState("c-general");
  const [draft, setDraft] = useState("");
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [typing, setTyping] = useState<{ conv: string; who: string } | null>(null);
  const [filter, setFilter] = useState("");
  const [logged, setLogged] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  const active = convs.find((c) => c.id === activeId) ?? convs[0]!;
  const thread = messages[active.id] ?? [];
  const members = active.members === "all" ? everyone : active.kind === "dm" ? [meId, ...active.members] : active.members;

  // Keep the newest message in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [thread.length, typing, activeId]);

  function open(id: string) {
    setActiveId(id);
    setConvs((all) => all.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
    box.current?.focus();
  }

  function openDm(personId: string) {
    if (personId === meId) return;
    const id = `dm-${personId}`;
    if (!convs.some((c) => c.id === id)) {
      setConvs((all) => [...all, { id, kind: "dm", name: people[personId]?.name ?? personId, members: [personId], unread: 0 }]);
      setMessages((all) => ({ ...all, [id]: all[id] ?? [] }));
    }
    open(id);
  }

  function post(conv: string, author: string, text: string) {
    const msg: Message = { id: nextId(), author, day: "Today", at: nowHHMM(), text };
    setMessages((all) => ({ ...all, [conv]: [...(all[conv] ?? []), msg] }));
    setFresh((s) => new Set(s).add(msg.id));
    if (conv !== activeId) setConvs((all) => all.map((c) => (c.id === conv ? { ...c, unread: c.unread + 1 } : c)));
  }

  /** Someone mentioned (or the person in a DM) types for a moment, then answers. */
  function maybeReply(conv: Conversation, text: string) {
    const mentioned = mentionsOf(text).filter((id) => id !== meId);
    const inConv = conv.members === "all" ? everyone : conv.members;
    const who = conv.kind === "dm" ? conv.members[0] : mentioned.find((id) => inConv.includes(id));
    if (!who) return;
    const lines = replies[who] ?? ["👍"];
    const line = lines[(text.length + seq) % lines.length]!;
    timers.current.push(window.setTimeout(() => setTyping({ conv: conv.id, who }), 900));
    timers.current.push(
      window.setTimeout(() => {
        setTyping(null);
        post(conv.id, who, conv.kind === "dm" ? line : `@${firstName(meId)} ${line}`);
      }, 2900),
    );
  }

  function runCommand(text: string) {
    const [, name = "", rest = ""] = /^\/(\w*)\s*([\s\S]*)$/.exec(text) ?? [];
    const toks = rest.match(/@[A-Za-z]+(?:-\d+)?/g) ?? [];
    const code = toks.find((t) => /-\d+$/.test(t));
    const person = toks.find((t) => !/-\d+$/.test(t));
    const me = `@${firstName(meId)}`;
    const words = rest.replace(/@[A-Za-z]+(?:-\d+)?/g, "").trim();
    let out: string;
    switch (name.toLowerCase()) {
      case "assign":
        out = code && person ? `${me} assigned ${code.toUpperCase()} to ${person}` : "Usage: /assign @SNG-1045 @John";
        break;
      case "status":
        out = code && words ? `${me} set ${code.toUpperCase()} to ${words.charAt(0).toUpperCase()}${words.slice(1)}` : "Usage: /status @SNG-1036 on site";
        break;
      case "sla": {
        const t = code ? tickets.find((x) => x.code === code.slice(1).toUpperCase()) : undefined;
        const v = t ? slaView(t) : undefined;
        out = !code ? "Usage: /sla @SNG-1036" : !v || v.kind === "none" ? `${code.toUpperCase()} has no SLA running` : `${code.toUpperCase()} · SLA ${v.label.toLowerCase()} · ${v.detail}`;
        break;
      }
      case "log": {
        const newCode = `SNG-${1048 + logged}`;
        setLogged((n) => n + 1);
        out = rest ? `${me} logged a call as @${newCode}: “${rest}”` : "Usage: /log Marula Hotel lift phone dead";
        break;
      }
      case "remind":
        out = rest ? `Reminder set for ${me}: ${rest}` : "Usage: /remind 15m check Marula";
        break;
      default:
        out = `Unknown command /${name}. Try /assign, /status, /sla, /log or /remind.`;
    }
    post(active.id, "system", out);
  }

  function send() {
    if (readOnly) return;
    const text = draft.trim();
    if (!text) return;
    if (text.startsWith("/")) runCommand(text);
    else {
      post(active.id, meId, text);
      maybeReply(active, text);
    }
    setDraft("");
    setCaret(0);
    if (box.current) box.current.style.height = "";
  }

  /* Autocomplete for @ and / */
  const trigger = useMemo(() => {
    if (dismissedAt === caret) return null;
    const before = draft.slice(0, caret);
    const slash = /^\/(\w*)$/.exec(before);
    if (slash) return { kind: "/" as const, query: slash[1] ?? "", start: 0 };
    const at = /(^|\s)@([\w-]*)$/.exec(before);
    if (at) return { kind: "@" as const, query: at[2] ?? "", start: caret - (at[2]?.length ?? 0) - 1 };
    return null;
  }, [draft, caret, dismissedAt]);

  const suggestions: Suggestion[] = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query.toLowerCase();
    if (trigger.kind === "/") {
      return commands.filter((c) => c.name.startsWith(q)).map((c) => ({ key: c.name, insert: `/${c.name} `, label: <span className="code-tag font-semibold">/{c.name}</span>, hint: `${c.hint} · ${c.usage}` }));
    }
    const ppl = everyone
      .filter((id) => people[id]!.name.toLowerCase().split(" ").some((w) => w.startsWith(q)))
      .map((id) => ({ key: id, insert: `@${firstName(id)} `, label: <span className="font-semibold">{people[id]?.name}</span>, hint: `${people[id]?.role} · ${presenceOf(id).label}`, avatar: id }));
    const refs = allRefs
      .filter((code) => q && (code.toLowerCase().includes(q) || (lookupRef(code)?.title.toLowerCase().includes(q) ?? false)))
      .slice(0, 5)
      .map((code) => ({ key: code, insert: `@${code} `, label: <span className="code-tag font-semibold">{code}</span>, hint: lookupRef(code)?.title }));
    const here = "here".startsWith(q) ? [{ key: "here", insert: "@here ", label: <span className="font-semibold">@here</span>, hint: "Everyone in this conversation" }] : [];
    return [...ppl, ...refs, ...here].slice(0, 8);
  }, [trigger]);

  const open_ = suggestions.length > 0;
  const active_ = Math.min(pick, Math.max(0, suggestions.length - 1));

  function choose(s: Suggestion) {
    if (!trigger) return;
    const next = draft.slice(0, trigger.start) + s.insert + draft.slice(caret);
    const pos = trigger.start + s.insert.length;
    setDraft(next);
    setCaret(pos);
    setPick(0);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos, pos);
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open_) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setPick((p) => (p + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const s = suggestions[active_];
        if (s) choose(s);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissedAt(caret);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  function insertAt() {
    const pos = box.current?.selectionStart ?? draft.length;
    const pre = draft.slice(0, pos);
    const add = pre && !/\s$/.test(pre) ? " @" : "@";
    const next = pre + add + draft.slice(pos);
    setDraft(next);
    setCaret(pos + add.length);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos + add.length, pos + add.length);
    });
  }

  const channels = convs.filter((c) => c.kind === "channel" && c.name.includes(filter.toLowerCase()));
  const dms = convs.filter((c) => c.kind === "dm" && c.name.toLowerCase().includes(filter.toLowerCase()));
  const pinned = [...new Set(thread.flatMap((msg) => [...msg.text.matchAll(/@([A-Za-z]+-\d+)/g)].map((x) => x[1]!.toUpperCase())))].map(lookupRef).filter((r): r is Ref => Boolean(r));

  const convButton = (c: Conversation) => {
    const on = c.id === active.id;
    return (
      <li key={c.id}>
        <button
          type="button"
          onClick={() => open(c.id)}
          aria-current={on ? "true" : undefined}
          className={cn("group flex h-9 w-full items-center gap-2.5 px-3 text-left text-[13.5px] transition-colors", on ? "bg-forest-800 text-paper" : c.unread ? "font-semibold text-ink hover:bg-sand-200" : "text-ink-2 hover:bg-sand-200")}
        >
          {c.kind === "channel" ? <IconHash size={15} className={on ? "text-sand-400" : "text-ink-3"} /> : <PersonAvatar id={c.members[0] as string} size={20} ring={on ? "ring-forest-800" : "ring-sand-100"} />}
          <span className="min-w-0 flex-1 truncate">{c.name}</span>
          {c.unread > 0 && !on && (
            <span key={c.unread} className="pop-in code-tag grid h-5 min-w-5 place-items-center bg-forest-700 px-1 text-[10px] font-semibold text-paper [--d:0s]">
              {c.unread}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <div className="paper-edge rise flex h-[calc(100dvh-11.75rem)] min-h-[560px] overflow-hidden bg-paper lg:h-[calc(100dvh-9.5rem)]">
      {/* Conversations */}
      <aside aria-label="Conversations" className="hidden w-[264px] shrink-0 flex-col border-r border-sand-300 bg-sand-100 lg:flex">
        <div className="flex items-center gap-2 border-b border-sand-300 p-3">
          <label className="relative flex h-9 flex-1 items-center border border-sand-300 bg-paper focus-within:border-forest-700">
            <span className="sr-only">Find a conversation</span>
            <IconSearch size={15} className="ml-2.5 text-ink-3" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find…" className="h-full min-w-0 flex-1 bg-transparent px-2 text-[13px] outline-none placeholder:text-ink-3/80" />
          </label>
        </div>
        <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto py-3">
          <div>
            <p className="eyebrow px-3 pb-1 text-ink-3">Channels</p>
            <ul>{channels.map(convButton)}</ul>
          </div>
          <div>
            <p className="eyebrow px-3 pb-1 text-ink-3">Direct messages</p>
            <ul>{dms.map(convButton)}</ul>
          </div>
        </nav>
        {/* Everyone in the organisation */}
        <div className="shrink-0 border-t border-sand-300 p-3">
          <p className="eyebrow mb-2 flex items-center justify-between text-ink-3">
            Everyone <span className="code-tag text-[10px] tracking-normal">{everyone.length}</span>
          </p>
          <ul className="grid grid-cols-6 gap-1.5">
            {everyone.map((id, i) => (
              <li key={id} className="pop-in" style={{ "--d": `${0.2 + i * 0.04}s` } as CSSProperties}>
                <button type="button" onClick={() => openDm(id)} disabled={id === meId} aria-label={`Message ${people[id]?.name}`} className="block transition-transform hover:-translate-y-0.5 disabled:opacity-60">
                  <PersonAvatar id={id} size={30} ring="ring-sand-100" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* The conversation */}
      <section aria-label={active.kind === "channel" ? `#${active.name}` : active.name} className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center gap-3 border-b border-sand-300 px-5 py-2.5">
          {active.kind === "channel" ? <IconHash size={20} className="shrink-0 text-forest-700" /> : <PersonAvatar id={active.members[0] as string} size={34} />}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-semibold text-ink">{active.name}</h1>
            <p className="truncate text-xs text-ink-3">{active.kind === "channel" ? active.topic : `${people[active.members[0] as string]?.role} · ${presenceOf(active.members[0] as string).label}`}</p>
          </div>
          <span className="hidden items-center sm:flex">
            {members.slice(0, 5).map((id, i) => (
              <span key={id} className={cn(i > 0 && "-ml-1.5")}>
                <Avatar id={id} size={26} />
              </span>
            ))}
            {members.length > 5 && <span className="code-tag ml-1.5 text-[11px] text-ink-3">+{members.length - 5}</span>}
          </span>
        </header>

        {/* Phones: conversations as a scrolling strip */}
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-sand-300 px-3 py-2 lg:hidden">
          {convs.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => open(c.id)}
              className={cn("flex h-8 shrink-0 items-center gap-1.5 border px-2.5 text-[12.5px]", c.id === active.id ? "border-forest-700 bg-forest-800 text-paper" : "border-sand-300 text-ink-2")}
            >
              {c.kind === "channel" ? `#${c.name}` : firstName(c.members[0] as string)}
              {c.unread > 0 && c.id !== active.id && <span className="code-tag bg-forest-700 px-1 text-[10px] text-paper">{c.unread}</span>}
            </button>
          ))}
        </div>

        <div ref={scroller} className="flex-1 overflow-y-auto py-3">
          <ol key={active.id} className="panel-in">
            {thread.length === 0 && (
              <li className="px-5 py-10 text-center text-sm text-ink-3">
                This is the start of your conversation with {active.name}. Say hello, or mention a ticket with @.
              </li>
            )}
            {thread.map((msg, idx) => {
              const prev = thread[idx - 1];
              const dayBreak = !prev || prev.day !== msg.day;
              const grouped = !dayBreak && prev?.author === msg.author && msg.author !== "system";
              const isFresh = fresh.has(msg.id);
              const mentionsMe = msg.author !== meId && msg.author !== "system" && (mentionsOf(msg.text).includes(meId) || /@here\b/i.test(msg.text));
              return (
                <li key={msg.id}>
                  {dayBreak && (
                    <div className="my-3 flex items-center gap-3 px-5" role="separator">
                      <span className="h-px flex-1 bg-sand-300" />
                      <span className="print-label text-ink-3">{msg.day}</span>
                      <span className="h-px flex-1 bg-sand-300" />
                    </div>
                  )}
                  {msg.author === "system" ? (
                    <div className={cn("mx-5 my-1.5 flex items-center gap-2.5 border border-sand-300 bg-sand-50 px-3 py-2 text-[13px] text-ink-2", isFresh && "msg-in")}>
                      <span className="code-tag grid size-6 shrink-0 place-items-center bg-forest-900 text-[12px] font-bold text-sand-400">/</span>
                      <span className="min-w-0 flex-1">
                        <RichText text={msg.text} meId={meId} />
                      </span>
                      <time className="code-tag shrink-0 text-[10.5px] text-ink-3">{msg.at}</time>
                    </div>
                  ) : (
                    <div className={cn("group relative flex gap-3 px-5 transition-colors hover:bg-sand-100/60", grouped ? "py-0.5" : "pt-2.5 pb-0.5", mentionsMe && "bg-[#fdf6ec]", isFresh && "msg-in")}>
                      {mentionsMe && <span aria-hidden="true" className="grow-up absolute inset-y-0 left-0 w-[3px] bg-risk" style={{ transformOrigin: "top" }} />}
                      <span className="w-9 shrink-0">
                        {grouped ? (
                          <time className="code-tag block pt-1 text-[10px] text-ink-3 opacity-0 group-hover:opacity-100">{msg.at}</time>
                        ) : (
                          <PersonAvatar id={msg.author} size={36} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        {!grouped && (
                          <p className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-[14px] font-semibold text-ink">{people[msg.author]?.name}</span>
                            <span className="text-[11.5px] text-ink-3">{people[msg.author]?.role}</span>
                            <time className="code-tag text-[10.5px] text-ink-3">{msg.at}</time>
                          </p>
                        )}
                        <p className="text-[14px] leading-relaxed break-words whitespace-pre-wrap text-ink">
                          <RichText text={msg.text} meId={meId} />
                        </p>
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="mt-1 flex gap-1">
                            {msg.reactions.map((r) => (
                              <span key={r.emoji} className="inline-flex h-6 items-center gap-1 border border-sand-300 bg-paper px-1.5 text-[12px]" title={r.by.map((id) => people[id]?.name).join(", ")}>
                                {r.emoji} <span className="code-tag text-[10.5px] text-ink-2">{r.by.length}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {typing && typing.conv === active.id && (
              <li className="msg-in flex items-center gap-2.5 px-5 pt-2 text-xs text-ink-3">
                <Avatar id={typing.who} size={22} />
                <TypingDots />
                {firstName(typing.who)} is typing…
              </li>
            )}
          </ol>
        </div>

        {/* Composer */}
        <div className="relative border-t border-sand-300 p-3">
          {open_ && (
            <ul role="listbox" aria-label={trigger?.kind === "/" ? "Commands" : "Mention"} className="pop-in absolute right-3 bottom-full left-3 z-20 mb-2 max-h-72 overflow-y-auto bg-paper py-1 shadow-[0_0_0_1px_rgb(16_36_31/0.12),0_18px_36px_-12px_rgb(10_33_28/0.35)] [--d:0s]">
              <li className="print-label px-3 pt-1.5 pb-1 text-ink-3">{trigger?.kind === "/" ? "Commands" : "People, tickets and @here"}</li>
              {suggestions.map((s, i) => (
                <li key={s.key} role="option" aria-selected={i === active_}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(s);
                    }}
                    onMouseEnter={() => setPick(i)}
                    className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px]", i === active_ ? "bg-forest-50" : "")}
                  >
                    {s.avatar ? <PersonAvatar id={s.avatar} size={24} /> : <span className="grid size-6 shrink-0 place-items-center bg-sand-100 text-ink-3">{trigger?.kind === "/" ? "/" : <IconAt size={14} />}</span>}
                    <span className="text-ink">{s.label}</span>
                    {s.hint && <span className="min-w-0 flex-1 truncate text-xs text-ink-3">{s.hint}</span>}
                    {i === active_ && <span className="code-tag shrink-0 text-[10px] text-ink-3">↵</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-1 border border-sand-300 bg-paper transition-colors focus-within:border-forest-700">
            <button type="button" onClick={insertAt} disabled={readOnly} aria-label="Mention someone or a ticket" className="grid size-11 shrink-0 place-items-center text-ink-3 transition hover:text-forest-700">
              <IconAt size={18} />
            </button>
            <textarea
              ref={box}
              value={draft}
              rows={1}
              onChange={(e) => {
                setDraft(e.target.value);
                setCaret(e.target.selectionStart);
                setPick(0);
                setDismissedAt(null);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
              disabled={readOnly}
              placeholder={readOnly ? "Read only: Snaglist support can’t post here" : `Message ${active.kind === "channel" ? `#${active.name}` : active.name} · @ to mention · / for commands`}
              aria-label="Message"
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-3 text-[14px] text-ink outline-none placeholder:text-ink-3/80"
            />
            <button
              type="button"
              onClick={send}
              disabled={readOnly || !draft.trim()}
              aria-label="Send"
              className="m-1 grid size-9 shrink-0 place-items-center bg-forest-700 text-paper transition hover:bg-forest-800 disabled:bg-sand-300 disabled:text-ink-3"
            >
              <IconSend size={17} />
            </button>
          </div>
          <p className="mt-1.5 hidden text-[11px] text-ink-3 sm:block">
            <span className="code-tag">Enter</span> to send · <span className="code-tag">Shift+Enter</span> new line · <span className="code-tag">@</span> people and tickets · <span className="code-tag">/</span> commands
          </p>
        </div>
      </section>

      {/* Details */}
      <aside aria-label="About this conversation" className="hidden w-[280px] shrink-0 flex-col overflow-y-auto border-l border-sand-300 2xl:flex">
        <div className="shrink-0 border-b border-sand-300 p-4">
          <p className="print-label text-ink-3">{active.kind === "channel" ? "Members" : "Person"}</p>
          <ul className="mt-3 space-y-2.5">
            {members.map((id, i) => (
              <li key={id} className="rise flex items-center gap-2.5" style={{ "--i": i } as CSSProperties}>
                <PersonAvatar id={id} size={28} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {people[id]?.name}
                    {id === meId && <span className="font-normal text-ink-3"> (you)</span>}
                  </span>
                  <span className="block truncate text-[11.5px] text-ink-3">
                    {people[id]?.role} · {presenceOf(id).label}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="shrink-0 border-b border-sand-300 p-4">
          <p className="print-label text-ink-3">Tickets mentioned here</p>
          {pinned.length ? (
            <ul className="mt-3 space-y-2">
              {pinned.map((r) => (
                <li key={r.code}>
                  <Link href={r.href} className="block border border-sand-300 p-2.5 transition hover:border-forest-700">
                    <span className="code-tag block text-[11px] font-semibold text-ink">{r.code}</span>
                    <span className="block truncate text-[12.5px] text-ink-2">{r.title}</span>
                    <span className="print-label mt-1 block text-ink-3">{r.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-ink-3">None yet. Mention one with @SNG-…</p>
          )}
        </div>
        <div className="shrink-0 p-4 text-xs leading-relaxed text-ink-3">
          <p className="flex items-center gap-2 font-semibold text-ink-2">
            <IconBell size={15} className="text-forest-700" /> Notifications
          </p>
          <p className="mt-1.5">When Snaglist moves to the phone, mentions and direct messages arrive as push notifications.</p>
          <button type="button" onClick={() => openDm(everyone.find((id) => id !== meId) ?? "u-naledi")} className="mt-3 inline-flex items-center gap-1.5 font-medium text-forest-700 hover:underline">
            <IconPlus size={14} /> New direct message
          </button>
        </div>
      </aside>
    </div>
  );
}
