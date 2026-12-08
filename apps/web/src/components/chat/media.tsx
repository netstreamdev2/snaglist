"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AiMark } from "@/components/brand/ai-mark";
import { IconClose, IconPlus } from "@/components/icons";
import { SNAG_AI } from "@/lib/ai-types";
import { cn } from "@/lib/cn";
import { fileKind, LIMITS, type ChatFile, type ChatTranscript } from "@/lib/chat-core";

/* ── Uploads ──────────────────────────────────────────────── */

/** Big photos are scaled to 2048 px on the long side as JPEG; GIFs and small images go as they are. */
export async function compressImage(file: File): Promise<File> {
  if (file.type === "image/gif" || file.size < 1.5 * 1024 * 1024 || !file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

async function imageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const b = await createImageBitmap(file);
    return { width: b.width, height: b.height };
  } catch {
    return null;
  }
}

/** Checks a file against chat's limits; returns a reason it can't go, or null. */
export function refuse(file: File): string | null {
  const kind = fileKind(file.type);
  if (!kind) return `${file.name}: only photos, videos and voice notes.`;
  if (file.size > LIMITS[kind] && kind !== "image") return `${file.name} is over ${LIMITS[kind] / 1048576} MB.`;
  return null;
}

export async function uploadChatFile(sb: SupabaseClient, where: { orgId: string; channelId: string; me: string }, input: File, extra?: Partial<ChatFile>): Promise<ChatFile> {
  const kind = fileKind(input.type)!;
  const file = kind === "image" ? await compressImage(input) : input;
  if (file.size > LIMITS[kind]) throw new Error(`${input.name} is over ${LIMITS[kind] / 1048576} MB.`);
  const ext = (file.name.match(/\.(\w{2,5})$/)?.[1] ?? file.type.split("/")[1]?.split(";")[0] ?? "bin").toLowerCase();
  const path = `${where.orgId}/${where.channelId}/${where.me}/${crypto.randomUUID()}.${ext}`;
  const contentType = file.type.split(";")[0]!;
  const { error } = await sb.storage.from("chat-files").upload(path, file, { contentType, upsert: false });
  if (error) throw new Error(`${input.name} didn't upload.`);
  const dims = kind === "image" ? await imageSize(file) : null;
  return { kind, path, name: input.name.slice(0, 120), mime: contentType, size: file.size, ...(dims ?? {}), ...extra };
}

/* ── Showing files ────────────────────────────────────────── */

export type Viewable = { src: string; name?: string };

/** Saves a photo to the computer. The link is a short-lived signed URL on another origin, so it's fetched first. */
async function download(item: Viewable) {
  try {
    const blob = await (await fetch(item.src)).blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = item.name || `snaglist-photo.${(blob.type.split("/")[1] ?? "jpg").replace("jpeg", "jpg")}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {
    window.open(item.src, "_blank", "noopener");
  }
}

/**
 * The photo viewer: large, sliding between every photo in the message
 * (arrows, ← and →, or swipe), with a counter, a strip of squares to jump,
 * and Download. Slides are instant under reduced motion.
 */
export function Lightbox({ items, start, onClose }: { items: Viewable[] | null; start: number; onClose: () => void }) {
  const [at, setAt] = useState(start);
  const [dx, setDx] = useState(0);
  const touch = useRef<number | null>(null);
  const n = items?.length ?? 0;
  const go = (i: number) => setAt(Math.max(0, Math.min(n - 1, i)));

  useEffect(() => {
    if (!items) return;
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setAt((i) => Math.min(n - 1, i + 1));
      if (e.key === "ArrowLeft") setAt((i) => Math.max(0, i - 1));
    };
    document.addEventListener("keydown", keys);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", keys);
      document.body.style.overflow = overflow;
    };
  }, [items, n, onClose]);

  if (!items || !n) return null;
  const current = items[at]!;
  const btn = "grid size-11 place-items-center bg-paper text-ink transition-colors hover:bg-sand-200 disabled:opacity-30";

  return (
    <div role="dialog" aria-modal="true" aria-label={`Photo ${at + 1} of ${n}`} className="fixed inset-0 z-[80] flex flex-col bg-forest-950/95 backdrop-blur-sm [animation:fade-in_.2s_ease-out_both]">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-3 text-paper">
        <span className="font-mono text-[12px] text-sand-300">{n > 1 ? `${at + 1} / ${n}` : "Photo"}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-sand-300">{current.name ?? ""}</span>
        <button type="button" onClick={() => void download(current)} className="flex h-10 items-center gap-2 bg-sand-400 px-4 text-[13.5px] font-semibold text-forest-950 transition-colors hover:bg-sand-300">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
            <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
          </svg>
          Download
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className={btn}>
          <IconClose size={18} />
        </button>
      </div>

      {/* The slides */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden"
        onClick={(e) => e.target === e.currentTarget && onClose()}
        onPointerDown={(e) => (touch.current = e.clientX)}
        onPointerMove={(e) => touch.current !== null && e.pointerType !== "mouse" && setDx(e.clientX - touch.current)}
        onPointerUp={(e) => {
          if (touch.current === null) return;
          const moved = e.clientX - touch.current;
          touch.current = null;
          setDx(0);
          if (moved < -50) go(at + 1);
          else if (moved > 50) go(at - 1);
        }}
      >
        <div className="flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `translateX(calc(${-at * 100}% + ${dx}px))` }}>
          {items.map((it, i) => (
            <div key={it.src} className="grid h-full w-full shrink-0 place-items-center p-4 sm:px-20" onClick={(e) => e.target === e.currentTarget && onClose()}>
              {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links */}
              <img src={it.src} alt={it.name ?? `Photo ${i + 1}`} draggable={false} className="max-h-full max-w-full object-contain shadow-2xl select-none" />
            </div>
          ))}
        </div>
        {n > 1 && (
          <>
            <button type="button" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous photo" className={cn(btn, "absolute top-1/2 left-4 -translate-y-1/2")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" onClick={() => go(at + 1)} disabled={at === n - 1} aria-label="Next photo" className={cn(btn, "absolute top-1/2 right-4 -translate-y-1/2")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </>
        )}
      </div>

      {/* Squares to jump between photos */}
      {n > 1 && (
        <div className="flex justify-center gap-2 px-4 py-3">
          {items.map((it, i) => (
            <button key={it.src} type="button" onClick={() => go(i)} aria-label={`Photo ${i + 1}`} aria-current={i === at} className={cn("size-14 overflow-hidden border-2 transition-[border-color,opacity]", i === at ? "border-sand-400" : "border-transparent opacity-55 hover:opacity-100")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links */}
              <img src={it.src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** Bars for a voice note, made from its path so they're stable (no audio decoding needed). */
function bars(seed: string, n = 36) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return Array.from({ length: n }, (_, i) => {
    h = Math.imul(h ^ (i + 1), 16777619);
    return 0.25 + ((h >>> 0) % 1000) / 1333;
  });
}

/** Our own voice-note player: a round play button, bars that fill as it plays, time. */
export function VoicePlayer({ url, file, tone = "light" }: { url?: string; file: ChatFile; tone?: "light" | "dark" }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const total = file.duration_ms ?? 0;
  const shape = bars(file.path);
  const progress = total ? Math.min(1, at / total) : 0;
  const dark = tone === "dark";

  useEffect(() => {
    if (!url) return;
    const a = new Audio(url);
    a.preload = "metadata";
    a.ontimeupdate = () => setAt(a.currentTime * 1000);
    a.onended = () => {
      setPlaying(false);
      setAt(0);
    };
    audio.current = a;
    return () => {
      a.pause();
      audio.current = null;
    };
  }, [url]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (playing) a.pause();
    else void a.play();
    setPlaying(!playing);
  };

  return (
    <div className="grid w-[300px] max-w-full gap-1">
    <div className={cn("flex items-center gap-3 rounded-2xl px-2.5 py-2", dark ? "bg-black/15" : "bg-paper/90 shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)]")}>
      <button type="button" onClick={toggle} disabled={!url} aria-label={playing ? "Pause voice note" : "Play voice note"} className={cn("grid size-9 shrink-0 place-items-center rounded-full transition-transform hover:scale-105 active:scale-95", dark ? "bg-sand-300 text-forest-950" : "bg-forest-700 text-paper")}>
        {playing ? (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 2h3v10H3zM8 2h3v10H8z" fill="currentColor" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 1.5v11l9-5.5z" fill="currentColor" />
          </svg>
        )}
      </button>
      <div
        className="flex h-8 flex-1 cursor-pointer items-center gap-[2px]"
        onClick={(e) => {
          const a = audio.current;
          if (!a || !total) return;
          const r = e.currentTarget.getBoundingClientRect();
          a.currentTime = (((e.clientX - r.left) / r.width) * total) / 1000;
        }}
        aria-hidden="true"
      >
        {shape.map((h, i) => (
          <span key={i} className={cn("w-[3px] flex-1 rounded-full transition-colors", i / shape.length < progress ? (dark ? "bg-sand-400" : "bg-forest-700") : dark ? "bg-forest-600" : "bg-sand-300")} style={{ height: `${h * 100}%` }} />
        ))}
      </div>
      <span className={cn("w-10 shrink-0 text-right font-mono text-[11px]", dark ? "text-sand-300" : "text-ink-3")}>{fmt(playing || at ? at : total)}</span>
    </div>
    <VoiceTranscript path={file.path} dark={dark} />
    </div>
  );
}

/* ── Transcripts: Snag AI writes a voice note out, once, for everyone ── */

export type TranscriptsApi = {
  get: (path: string) => ChatTranscript | undefined;
  /** False in support sessions (read only): they see transcripts but can't ask for new ones. */
  canAsk: boolean;
  /** Asks the server; resolves with an error message, or null when it worked. */
  request: (path: string) => Promise<string | null>;
};
export const TranscriptsContext = createContext<TranscriptsApi | null>(null);

/** Asks /api/chat/transcribe (the session cookie says who's asking). */
export async function requestTranscript(path: string): Promise<{ transcript: ChatTranscript } | { error: string }> {
  try {
    const res = await fetch("/api/chat/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; transcript?: ChatTranscript; error?: string } | null;
    if (j?.ok && j.transcript) return { transcript: j.transcript };
    return { error: j?.error ?? "Couldn't write that out. Try again." };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

function VoiceTranscript({ path, dark }: { path: string; dark: boolean }) {
  const api = useContext(TranscriptsContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [english, setEnglish] = useState(false);
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!api) return null;
  const t = api.get(path);

  const ask = async () => {
    setBusy(true);
    setError(null);
    const e = await api.request(path);
    setBusy(false);
    setError(e);
  };

  if (!t && !api.canAsk) return null;
  if (!t)
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void ask()}
          disabled={busy}
          className={cn("inline-flex h-6 items-center gap-1.5 px-1 text-[11.5px] font-medium transition-colors disabled:cursor-wait", dark ? "text-sand-300 hover:text-paper" : "hover:bg-[#efedff]")}
          style={dark ? undefined : { color: SNAG_AI.bg }}
          aria-live="polite"
        >
          <AiMark size={14} thinking={busy} node={dark ? SNAG_AI.node : undefined} />
          {busy ? "Writing it out…" : "Transcribe"}
        </button>
        {error && <span className={cn("text-[11px]", dark ? "text-[#ffb4a8]" : "text-[#b3261e]")}>{error}</span>}
      </div>
    );

  const text = english && t.english ? t.english : t.body;
  const long = text.length > 320;
  return (
    <div
      className={cn("rise border border-l-2 px-2.5 py-2 text-[13px] leading-relaxed", dark ? "border-forest-700 bg-forest-800/70 text-sand-100" : "border-sand-300 bg-paper text-ink")}
      style={{ borderLeftColor: dark ? SNAG_AI.node : SNAG_AI.bg, ["--dur" as string]: "380ms" }}
    >
      <div className={cn("mb-1 flex items-center gap-1.5 text-[10.5px] font-medium tracking-wide uppercase", dark ? "text-sand-300" : "text-ink-3")}>
        <AiMark size={12} node={dark ? SNAG_AI.node : undefined} className={dark ? undefined : "text-[#4b3fd1]"} />
        <span>Transcript</span>
        {t.language && text && <span className={cn("border px-1 py-px font-mono text-[9.5px] tracking-normal normal-case", dark ? "border-forest-600" : "border-sand-300")}>{english && t.english ? "English" : t.language}</span>}
        <span className="ml-auto flex items-center gap-3 tracking-normal normal-case">
          {t.english && (
            <button type="button" onClick={() => setEnglish((v) => !v)} className={cn("text-[10.5px] underline underline-offset-2", dark ? "hover:text-paper" : "hover:text-ink")}>
              {english ? `Show ${t.language ?? "original"}` : "Show English"}
            </button>
          )}
          {text && (
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(text).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                })
              }
              aria-label="Copy transcript"
              className={cn("text-[10.5px] underline underline-offset-2", dark ? "hover:text-paper" : "hover:text-ink")}
              aria-live="polite"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          )}
        </span>
      </div>
      {text ? (
        <p className={cn("whitespace-pre-wrap break-words select-text", long && !all && "line-clamp-5")}>{text}</p>
      ) : (
        <p className={cn("italic", dark ? "text-sand-300" : "text-ink-3")}>No speech in this voice note.</p>
      )}
      {long && (
        <button type="button" onClick={() => setAll((v) => !v)} className={cn("mt-1 text-[11px] underline underline-offset-2", dark ? "text-sand-300 hover:text-paper" : "text-ink-3 hover:text-ink")}>
          {all ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );
}

export function Attachments({ files, urls, onOpen, mine, onAddToTicket }: { files: ChatFile[]; urls: Record<string, string>; onOpen: (items: Viewable[], index: number) => void; mine?: boolean; /** Put one photo on a ticket (chat, not the phone's own viewer). */ onAddToTicket?: (file: ChatFile) => void }) {
  const images = files.filter((f) => f.kind === "image");
  const others = files.filter((f) => f.kind !== "image");
  const viewable = images.filter((f) => urls[f.path]).map((f) => ({ src: urls[f.path]!, name: f.name }));
  return (
    <div className="grid gap-1.5">
      {/* Photos as rounded tiles; click for the viewer; under the pointer, "Add to ticket" */}
      {images.length > 0 && (
        <div className={cn("flex max-w-[340px] flex-wrap gap-1", mine && "justify-end")}>
          {images.map((f) => {
            const src = urls[f.path];
            return (
              <span key={f.path} className="group relative size-[104px] shrink-0 overflow-hidden rounded-[14px] bg-sand-100 shadow-[0_0_0_1px_rgb(0_0_0/0.06)]">
                <button type="button" onClick={() => src && onOpen(viewable, Math.max(0, viewable.findIndex((v) => v.src === src)))} className="block size-full" aria-label={`Open photo ${f.name ?? ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links */}
                  {src ? <img src={src} alt={f.name ?? "Photo"} loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.06]" /> : <span className="block size-full animate-pulse bg-sand-200" />}
                  <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-forest-950/55 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                </button>
                {onAddToTicket && (
                  <button
                    type="button"
                    onClick={() => onAddToTicket(f)}
                    title="Put this photo on a ticket"
                    className="absolute inset-x-1.5 bottom-1.5 flex h-7 translate-y-2 items-center justify-center gap-1 rounded-lg bg-paper/95 text-[11.5px] font-semibold text-forest-800 opacity-0 shadow-[0_6px_14px_-6px_rgb(0_0_0/0.5)] transition-[opacity,translate] duration-300 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100"
                  >
                    <IconPlus size={13} strokeWidth={2.2} aria-hidden="true" />
                    Add to ticket
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
      {others.map((f) =>
        f.kind === "video" ? (
          <video key={f.path} src={urls[f.path]} controls preload="metadata" className="max-h-[280px] max-w-[420px] rounded-[14px] bg-forest-950" />
        ) : (
          <VoicePlayer key={f.path} url={urls[f.path]} file={f} tone={mine ? "dark" : "light"} />
        ),
      )}
    </div>
  );
}

/* ── Recording a voice note ───────────────────────────────── */

export type Recording = { blob: Blob; ms: number; mime: string };

/** Records from the microphone (with permission), up to three minutes. Level 0–1 drives the meter. */
export function useRecorder(onDone: (r: Recording) => void) {
  const [state, setState] = useState<"idle" | "recording" | "denied">("idle");
  const [ms, setMs] = useState(0);
  const [level, setLevel] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; began: number; timer: number; raf: number; cancel: boolean; ctx: AudioContext } | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const stop = (cancel = false) => {
    const r = rec.current;
    if (!r) return;
    r.cancel = cancel;
    if (r.mr.state !== "inactive") r.mr.stop();
  };

  const start = async () => {
    if (rec.current) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("denied");
      return;
    }
    const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);
    const began = performance.now();
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      setLevel(Math.min(1, peak / 64));
      if (rec.current) rec.current.raf = requestAnimationFrame(tick);
    };
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      const r = rec.current;
      rec.current = null;
      if (!r) return;
      cancelAnimationFrame(r.raf);
      window.clearInterval(r.timer);
      r.stream.getTracks().forEach((t) => t.stop());
      void r.ctx.close();
      setState("idle");
      setLevel(0);
      const took = Math.min(LIMITS.voiceMs, performance.now() - r.began);
      setMs(0);
      if (!r.cancel && took > 600 && chunks.length) done.current({ blob: new Blob(chunks, { type: mr.mimeType || "audio/webm" }), ms: Math.round(took), mime: (mr.mimeType || "audio/webm").split(";")[0]! });
    };
    rec.current = {
      mr,
      stream,
      began,
      ctx,
      cancel: false,
      raf: 0,
      timer: window.setInterval(() => {
        const t = performance.now() - began;
        setMs(t);
        if (t >= LIMITS.voiceMs) stop();
      }, 200),
    };
    rec.current.raf = requestAnimationFrame(tick);
    mr.start(250);
    setState("recording");
  };

  useEffect(() => () => stop(true), []);
  return { state, ms, level, start, stop: () => stop(false), cancel: () => stop(true) };
}
