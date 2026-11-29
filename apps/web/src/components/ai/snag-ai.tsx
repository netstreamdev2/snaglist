"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { SNAG_AI, type AiActResult, type AiAnswer, type AiCard, type AiTurn } from "@/lib/ai-types";
import { prefersReducedMotion } from "@/lib/motion";
import { AiAvatar } from "@/components/brand/ai-mark";
import { IconArrowRight, IconCheck, IconClose, IconSend } from "@/components/icons";

/*
 * Snag AI on the console: a slim panel that slides in from the right and
 * leaves the page usable beside it. Ask in plain words; answers are short,
 * with the tickets, clients and figures they're about as cards. When you ask
 * it to do something, it prepares a card and nothing happens until you tap
 * to confirm: then it's done as you, through the same rules as the forms.
 * Ctrl+J (or ⌘J) opens and closes it; Esc closes it. The conversation
 * stays while you move between pages.
 */

type Turn = AiTurn & { id: number; done?: Record<string, AiActResult> };
type State = { open: boolean; turns: Turn[]; busy: boolean; ready: boolean; who: { first: string; scope: string; suggestions: string[] } | null };

let state: State = { open: false, turns: [], busy: false, ready: false, who: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useAi = () => useSyncExternalStore(subscribe, () => state, () => state);
let seq = 0;

export const toggleSnagAi = (open?: boolean) => set({ open: open ?? !state.open });

/** The top bar's button. Hidden where Snag AI isn't available (outside a workspace, support sessions). */
export function AskSnagButton() {
  const s = useAi();
  if (!s.ready) return null;
  return (
    <button
      type="button"
      onClick={() => toggleSnagAi()}
      aria-expanded={s.open}
      aria-label="Ask Snag AI (Ctrl+J)"
      className={cn("group flex h-11 items-center gap-2.5 border pr-3.5 pl-1.5 text-sm font-semibold transition", s.open ? "border-[#4b3fd1] bg-[#efedff] text-[#2a2380]" : "border-sand-300 text-ink-2 hover:border-[#4b3fd1] hover:bg-paper hover:text-ink")}
    >
      <AiAvatar size={30} thinking={s.busy} />
      Ask
      <span className="font-mono text-[10px] text-ink-3">Ctrl J</span>
    </button>
  );
}

const SLA_TONE: Record<string, string> = { ok: "text-forest-700", risk: "text-risk", breached: "text-breach", paused: "text-desk-dev", met: "text-forest-700", missed: "text-breach" };

function Card({ card, done, onDo }: { card: AiCard; done?: AiActResult; onDo: (card: Extract<AiCard, { type: "proposal" }>) => void }) {
  const router = useRouter();
  if (card.type === "ticket")
    return (
      <button type="button" onClick={() => router.push(`/tickets?ticket=${card.code}`)} className="group flex w-full items-center gap-3 border border-sand-300 bg-paper px-3 py-2 text-left transition hover:border-forest-700">
        <span className="min-w-0 flex-1">
          <span className="font-mono text-[10.5px] font-semibold text-ink-3">
            {card.code} · {card.status}
          </span>
          <span className="block truncate text-[13px] font-semibold text-ink">{card.title}</span>
        </span>
        <span className={cn("shrink-0 font-mono text-[10.5px]", SLA_TONE[card.sla])}>{card.slaText}</span>
      </button>
    );
  if (card.type === "client")
    return (
      <button type="button" onClick={() => router.push(`/clients?client=${card.id}`)} className="flex w-full items-center gap-3 border border-sand-300 bg-paper px-3 py-2 text-left transition hover:border-forest-700">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-ink">{card.name}</span>
          <span className="block truncate text-[11.5px] text-ink-3">{card.line}</span>
        </span>
        <IconArrowRight size={14} className="text-ink-3" />
      </button>
    );
  if (card.type === "figure")
    return (
      <div className="border border-sand-300 bg-paper px-3 py-2">
        <p className="print-label text-ink-3">{card.label}</p>
        <p className="mt-0.5 font-mono text-[17px] font-semibold text-ink">{card.value}</p>
        {card.note && <p className="text-[11px] text-ink-3">{card.note}</p>}
      </div>
    );
  return <Proposal card={card} done={done} onDo={onDo} />;
}

function Proposal({ card, done, onDo }: { card: Extract<AiCard, { type: "proposal" }>; done?: AiActResult; onDo: (card: Extract<AiCard, { type: "proposal" }>) => void }) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  const [pending, setPending] = useState(false);
  const verb = card.kind === "log_ticket" ? "Log it" : card.kind === "move_ticket" ? "Do it" : card.kind === "ticket_update" ? "Post it" : "Add it";
  return (
    <div className={cn("pop-in border bg-paper", dismissed ? "border-sand-300 opacity-60" : "border-[#4b3fd1]")} style={{ boxShadow: dismissed ? undefined : `inset 3px 0 0 ${SNAG_AI.bg}` }}>
      <div className="px-3.5 pt-3 pb-2">
        <p className="font-mono text-[9.5px] tracking-[0.12em] text-[#4b3fd1] uppercase">Ready when you are</p>
        <p className="mt-0.5 text-[14px] font-semibold text-ink">{card.heading}</p>
        <dl className="mt-2 grid grid-cols-[84px_1fr] gap-x-3 gap-y-1 text-[12.5px]">
          {card.lines.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {done ? (
        <div className={cn("flex items-center gap-2 border-t px-3.5 py-2.5 text-[12.5px] font-semibold", done.ok ? "border-forest-200 bg-forest-50 text-forest-800" : "border-[#efc2bb] bg-[#fbe9e6] text-breach")}>
          {done.ok ? <IconCheck size={14} /> : null}
          {done.ok ? done.message : done.error}
          {done.ok && done.code && (
            <button type="button" onClick={() => router.push(`/tickets?ticket=${done.code}`)} className="ml-auto underline underline-offset-4">
              Open {done.code}
            </button>
          )}
        </div>
      ) : dismissed ? (
        <p className="border-t border-sand-300 px-3.5 py-2 text-[12px] text-ink-3">Left it.</p>
      ) : (
        <div className="flex gap-1.5 border-t border-sand-300/70 p-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setPending(true);
              onDo(card);
            }}
            className="h-9 flex-1 text-[13px] font-semibold text-white transition disabled:opacity-60"
            style={{ background: SNAG_AI.bg }}
          >
            {pending ? "Doing it…" : verb}
          </button>
          <button type="button" onClick={() => setDismissed(true)} className="h-9 border border-sand-300 px-3 text-[12.5px] text-ink-2 hover:border-forest-700">
            Not now
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The panel itself; rendered once in the workspace layout. `who` says how
 * Snag AI addresses the person and what it can see for them.
 */
export function SnagAiHost({ who }: { who: { first: string; scope: string; suggestions: string[] } }) {
  const s = useAi();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [text, setText] = useState("");
  const [closing, setClosing] = useState(false);
  const [, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    set({ ready: true, who });
    return () => set({ ready: false, open: false });
  }, [who]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleSnagAi();
      } else if (e.key === "Escape" && state.open) toggleSnagAi(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (s.open) window.setTimeout(() => box.current?.focus(), 80);
  }, [s.open]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [s.turns.length, s.busy]);

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || state.busy) return;
    setText("");
    const turns: Turn[] = [...state.turns, { id: ++seq, role: "user", text: question }];
    set({ turns, busy: true });
    const ticket = params.get("ticket") ?? undefined;
    const page = path.split("/").filter(Boolean)[0] ?? "dashboard";
    let answer: AiAnswer;
    try {
      const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turns: turns.map(({ role, text }) => ({ role, text })), context: { ticket, page } }) });
      answer = (await res.json()) as AiAnswer;
    } catch {
      answer = { ok: false, error: "Couldn't reach Snag AI. Check the connection and try again." };
    }
    set({ busy: false, turns: [...state.turns, { id: ++seq, role: "assistant", text: answer.ok ? answer.reply : answer.error, cards: answer.ok ? answer.cards : [] }] });
  };

  const act = async (turnId: number, card: Extract<AiCard, { type: "proposal" }>) => {
    let result: AiActResult;
    try {
      const res = await fetch("/api/ai/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: card.kind, payload: card.payload }) });
      result = (await res.json()) as AiActResult;
    } catch {
      result = { ok: false, error: "That didn't go through. Try again." };
    }
    set({ turns: state.turns.map((t) => (t.id === turnId ? { ...t, done: { ...(t.done ?? {}), [card.id]: result } } : t)) });
    if (result.ok) start(() => router.refresh());
  };

  const close = () => (prefersReducedMotion() ? toggleSnagAi(false) : setClosing(true));
  if (!s.open && !closing) return null;

  return (
    <aside
      aria-label="Snag AI"
      className={cn("fixed top-0 right-0 bottom-0 z-40 flex w-full max-w-[420px] flex-col border-l border-sand-300 bg-sand-100 shadow-[-24px_0_48px_-24px_rgb(10_33_28/0.35)] lg:top-[72px]", closing ? "drawer-out" : "drawer-right")}
      onAnimationEnd={(e) => {
        if (closing && e.target === e.currentTarget) {
          setClosing(false);
          toggleSnagAi(false);
        }
      }}
    >
      <header className="flex items-center gap-3 border-b border-sand-300 bg-paper px-4 py-3">
        <AiAvatar size={34} thinking={s.busy} />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink">Snag AI</p>
          <p className="truncate text-[11.5px] text-ink-3">{who.scope}</p>
        </div>
        {s.turns.length > 0 && (
          <button type="button" onClick={() => set({ turns: [] })} className="h-8 border border-sand-300 px-2.5 text-[12px] text-ink-2 hover:border-forest-700">
            New chat
          </button>
        )}
        <button type="button" onClick={close} aria-label="Close Snag AI" className="grid size-8 place-items-center text-ink-2 hover:bg-sand-100 hover:text-ink">
          <IconClose size={16} />
        </button>
      </header>

      <div ref={list} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {s.turns.length === 0 && (
          <div className="rise pt-6">
            <p className="font-display text-[26px] leading-tight text-ink">
              What do you need, <span className="display-italic" style={{ color: SNAG_AI.bg }}>{who.first}?</span>
            </p>
            <p className="mt-2 text-[13px] text-ink-3">Ask about your work, or tell me to log something. I prepare it; you confirm it.</p>
            <div className="mt-5 grid gap-1.5">
              {who.suggestions.map((q, i) => (
                <button key={q} type="button" onClick={() => void send(q)} className="rise flex items-center justify-between border border-sand-300 bg-paper px-3 py-2.5 text-left text-[13px] text-ink transition hover:border-[#4b3fd1]" style={{ "--i": i + 1 } as CSSProperties}>
                  {q}
                  <IconArrowRight size={14} className="text-ink-3" />
                </button>
              ))}
            </div>
          </div>
        )}
        {s.turns.map((t) =>
          t.role === "user" ? (
            <div key={t.id} className="msg-in flex justify-end">
              <p className="max-w-[85%] border border-sand-300 bg-sand-50 px-3 py-2 text-[13.5px] whitespace-pre-wrap text-ink">{t.text}</p>
            </div>
          ) : (
            <div key={t.id} className="msg-in flex gap-2.5">
              <AiAvatar size={24} />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap text-ink">{t.text}</p>
                {t.cards && t.cards.length > 0 && (
                  <div className={cn("gap-1.5", t.cards.every((c) => c.type === "figure") ? "grid grid-cols-2" : "grid")}>
                    {t.cards.map((c, i) => (
                      <Card key={c.type === "proposal" ? c.id : `${c.type}-${i}`} card={c} done={c.type === "proposal" ? t.done?.[c.id] : undefined} onDo={(card) => void act(t.id, card)} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ),
        )}
        {s.busy && (
          <div className="flex items-center gap-2.5 text-[12.5px] text-ink-3">
            <AiAvatar size={24} thinking />
            Looking into it…
          </div>
        )}
      </div>

      <form
        className="border-t border-sand-300 bg-paper p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <div className="flex items-end gap-2 border border-sand-300 bg-paper px-3 py-2 focus-within:border-[#4b3fd1]">
          <textarea
            ref={box}
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(text);
              }
            }}
            maxLength={2000}
            placeholder="Ask, or say “log a ticket for…”"
            className="max-h-[120px] min-h-[24px] flex-1 resize-none bg-transparent text-[13.5px] leading-6 text-ink outline-none placeholder:text-ink-3"
          />
          <button type="submit" disabled={s.busy || !text.trim()} aria-label="Send" className="grid size-8 shrink-0 place-items-center text-white transition disabled:opacity-40" style={{ background: SNAG_AI.bg }}>
            <IconSend size={15} />
          </button>
        </div>
        <p className="mt-1.5 text-[10.5px] text-ink-3">Snag AI only sees what you can see, and changes nothing until you confirm.</p>
      </form>
    </aside>
  );
}
