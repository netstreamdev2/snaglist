"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/motion";
import { useRecorder, VoicePlayer, type Recording } from "@/components/chat/media";
import { IconAlert, IconCamera, IconCheck, IconClose } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Panel, StepHead } from "./bits";
import { burstFrom } from "./fx";

/*
 * Step 6: log it. Everything on one page, each part with a way back to
 * change it; anything that would make it clearer is pointed out; photos and
 * a voice note for whoever goes out (Log it is in the bottom bar, so it all
 * fits one screen). Then the finale: the screen floods
 * forest green out of the button, a check draws itself, the ticket's
 * number rolls in, and you land on the ticket.
 */

export type Photo = { id: string; file: File; preview: string };
export type Voice = Recording & { url: string };
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

export type ReviewLine = { key: string; label: string; value: ReactNode; step: string; ok: boolean };
export type Missing = { key: string; label: string; step: string };

export function ReviewStep({
  hue,
  lines,
  missing,
  onJump,
  photos,
  onPhotos,
  voice,
  onVoice,
  onError,
  error,
}: {
  hue: string;
  lines: ReviewLine[];
  missing: Missing[];
  onJump: (step: string) => void;
  photos: Photo[];
  onPhotos: (p: Photo[]) => void;
  voice: Voice | null;
  onVoice: (v: Voice | null) => void;
  onError: (e: string) => void;
  error: string | null;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <StepHead n={6} of={6} title="Ready to log it?" hint="Check it reads right. The moment you log it, the SLA clock starts and the right people hear about it on their phones and here." />

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
      <div className="glass stage-scroll grid min-h-0 content-start rounded-[24px]">
        {lines.map((l, i) => (
          <div key={l.key} className={cn("flex items-start gap-4 px-5 py-3 sm:px-6 [animation:rise_.45s_var(--ease-soft)_both] [@media(min-height:860px)]:py-4", i > 0 && "border-t border-[rgb(16_36_31/0.07)]")} style={{ animationDelay: `${i * 70}ms` }}>
            <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", l.ok ? "text-paper" : "shadow-[inset_0_0_0_1.5px_rgb(16_36_31/0.2)]")} style={l.ok ? { background: hue } : undefined}>
              {l.ok && <IconCheck size={13} strokeWidth={2.6} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold tracking-wide text-ink-3 uppercase">{l.label}</p>
              <div className="mt-0.5 text-[14.5px] leading-relaxed text-ink">{l.value}</div>
            </div>
            <button type="button" onClick={() => onJump(l.step)} className="shrink-0 rounded-lg px-2.5 py-1 text-[12.5px] font-semibold text-forest-700 hover:bg-forest-50">
              Change
            </button>
          </div>
        ))}
      </div>

      <div className="stage-scroll-dark grid min-h-0 content-start gap-4">
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[rgb(180_83_9/0.16)] px-4 py-3 text-[13.5px] text-on-dark shadow-[inset_0_0_0_1px_rgb(240_181_106/0.3)]">
          <IconAlert size={16} className="shrink-0 text-[#f0b56a]" />
          <span>Clearer with:</span>
          {missing.map((m) => (
            <button key={m.key} type="button" onClick={() => onJump(m.step)} className="rounded-lg bg-paper/10 px-2.5 py-1 text-[12.5px] font-semibold text-paper shadow-[inset_0_0_0_1px_rgb(255_253_249/0.15)] hover:bg-paper/20">
              {m.label}
            </button>
          ))}
        </div>
      )}

      <Attachments photos={photos} onPhotos={onPhotos} voice={voice} onVoice={onVoice} onError={onError} />

      {error && (
        <p role="alert" className="rounded-2xl bg-[rgb(179_38_30/0.2)] px-4 py-3 text-[13.5px] text-[#ffd9d4] shadow-[inset_0_0_0_1px_rgb(255_160_150/0.3)] [animation:rise_.3s_var(--ease-soft)_both]">
          {error}
        </p>
      )}

      </div>
      </div>
    </div>
  );
}

function Attachments({ photos, onPhotos, voice, onVoice, onError }: { photos: Photo[]; onPhotos: (p: Photo[]) => void; voice: Voice | null; onVoice: (v: Voice | null) => void; onError: (e: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRecorder((r) => onVoice({ ...r, url: URL.createObjectURL(r.blob) }));
  const add = (files: File[]) => {
    const ok = files.filter((f) => PHOTO_TYPES.includes(f.type)).slice(0, 6 - photos.length);
    if (files.length > ok.length) onError("Photos only (JPEG, PNG, WebP), up to 6.");
    onPhotos([...photos, ...ok.map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }))]);
  };
  return (
    <Panel className="grid gap-3">
      <p className="text-[12px] font-semibold tracking-wide text-ink-3 uppercase">Photos and a voice note · optional</p>
      <div className="flex flex-wrap items-center gap-2.5">
        {photos.map((p) => (
          <span key={p.id} className="relative size-[72px] overflow-hidden rounded-2xl shadow-[0_0_0_1px_rgb(16_36_31/0.1),0_12px_24px_-14px_rgb(0_0_0/0.5)] [animation:pop-in_.4s_var(--ease-soft)_both]">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={p.preview} alt="" className="size-full object-cover" />
            <button type="button" onClick={() => onPhotos(photos.filter((x) => x.id !== p.id))} aria-label="Remove photo" className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-lg bg-forest-950/80 text-paper">
              <IconClose size={12} />
            </button>
          </span>
        ))}
        {photos.length < 6 && (
          <button
            type="button"
            onClick={(e) => {
              burstFrom(e.currentTarget, "#1a4f43", 6);
              input.current?.click();
            }}
            className="grid size-[72px] place-items-center rounded-2xl border-2 border-dashed border-sand-500 bg-paper/50 text-ink-3 transition-[border-color,color,translate] hover:-translate-y-0.5 hover:border-forest-700 hover:text-forest-700"
          >
            <span className="grid place-items-center gap-1 text-[12px] font-semibold">
              <IconCamera size={22} /> Photo
            </span>
          </button>
        )}
        <input ref={input} type="file" accept={PHOTO_TYPES.join(",")} multiple hidden onChange={(e) => (add([...(e.target.files ?? [])]), (e.target.value = ""))} />
      </div>
      {voice ? (
        <div className="flex items-center gap-2">
          <VoicePlayer url={voice.url} file={{ kind: "audio", path: voice.url, duration_ms: voice.ms }} />
          <button type="button" onClick={() => onVoice(null)} aria-label="Remove voice note" className="grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-[rgb(16_36_31/0.06)] hover:text-breach">
            <IconClose size={14} />
          </button>
        </div>
      ) : recorder.state === "recording" ? (
        <div className="flex items-center gap-3 rounded-2xl bg-breach/10 px-4 py-2.5">
          <span className="size-2.5 animate-pulse rounded-full bg-breach motion-reduce:animate-none" />
          <span className="font-mono text-[13px] text-breach">
            {Math.floor(recorder.ms / 60000)}:{String(Math.floor((recorder.ms % 60000) / 1000)).padStart(2, "0")}
          </span>
          <span className="flex-1 text-[12.5px] text-ink-3">Recording · up to 3:00</span>
          <button type="button" onClick={recorder.cancel} className="h-8 rounded-lg bg-paper/80 px-3 text-[12.5px] font-semibold">
            Cancel
          </button>
          <button type="button" onClick={recorder.stop} className="h-8 rounded-lg bg-forest-700 px-3 text-[12.5px] font-semibold text-paper">
            Done
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => void recorder.start()} className="glass-inset lift flex h-11 items-center gap-2.5 justify-self-start rounded-xl px-4 text-[13.5px] font-semibold text-ink">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true">
            <path d="M9 3.5h6v9.5H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7" />
          </svg>
          Record a voice note
          {recorder.state === "denied" && <span className="text-[12px] font-normal text-breach">· the browser blocked the microphone</span>}
        </button>
      )}
    </Panel>
  );
}

/**
 * Logged: forest green floods out of the button to fill the screen, a check
 * draws itself, the number rolls in, and who's been told. Then `onDone`.
 */
export function Finale({ number, from, told, onDone }: { number: number; from: DOMRect | null; told: string; onDone: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const reduced = prefersReducedMotion();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const r = from ?? new DOMRect(w / 2 - 80, h / 2 - 26, 160, 52);
    const grow = el.animate(
      [
        { clipPath: `inset(${r.top}px ${w - r.right}px ${h - r.bottom}px ${r.left}px round 16px)`, backgroundColor: "#1a4f43" },
        { clipPath: "inset(0px 0px 0px 0px round 0px)", backgroundColor: "#0f2e27" },
      ],
      { duration: reduced ? 0 : 760, easing: "cubic-bezier(0.7, 0, 0.2, 1)", fill: "forwards" },
    );
    const t = window.setTimeout(() => done.current(), reduced ? 900 : 2300);
    return () => {
      grow.cancel();
      window.clearTimeout(t);
    };
  }, [from]);
  return (
    <div ref={panel} role="status" aria-live="assertive" className="fixed inset-0 z-[68] grid place-items-center bg-forest-900 text-paper">
      <div className="flex flex-col items-center gap-6 px-6 text-center">
        <span className="grid size-24 place-items-center rounded-[30px] bg-paper/10 shadow-[inset_0_0_0_1px_rgb(255_253_249/0.18)] [animation:pop-in_.5s_var(--ease-soft)_.55s_both]">
          <svg viewBox="0 0 24 24" className="size-14 text-[#c6f36b]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="square" aria-hidden="true">
            <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="draw" style={{ "--d": "0.75s", "--dur": "0.5s" } as CSSProperties} />
          </svg>
        </span>
        <p className="font-display text-[clamp(48px,7vw,88px)] leading-none font-[420] tracking-[-0.02em]">
          <span className="text-sand-300">SNG-</span>
          <Odometer value={String(number)} />
        </p>
        <p className="font-display text-[26px] leading-tight [animation:rise_.6s_var(--ease-soft)_1.1s_both]">
          Logged. <span className="display-italic text-sand-300">The SLA clock is running.</span>
        </p>
        <p className="text-[15px] text-on-dark/75 [animation:rise_.6s_var(--ease-soft)_1.35s_both]">{told}</p>
      </div>
    </div>
  );
}
