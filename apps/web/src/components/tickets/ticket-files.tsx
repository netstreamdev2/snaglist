"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatWhen } from "@/lib/datetime";
import { localTime } from "@/lib/local-time";
import { createClient } from "@/lib/supabase/client";
import { compressImage, Lightbox, useRecorder, VoicePlayer, type Viewable } from "@/components/chat/media";
import { useLive } from "@/components/live/live-data";
import { IconCamera } from "@/components/icons";

/*
 * A ticket's photos and voice notes in the drawer: the same files the
 * phone shows (private bucket ticket-files, rows in ticket_attachments,
 * signed links for an hour). Photos open in the viewer, voice notes play
 * here. Anyone in the workspace adds more: pick photos or record a note
 * (three minutes at most); the history gets an "attachment" event and the
 * team hears about it.
 */

type FileRow = { id: string; kind: "photo" | "voice"; path: string; url: string | null; durationMs: number | null; by: string | null; at: string };
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function TicketFiles({ ticketId, version, canAdd }: { ticketId: string; version: number; canAdd: boolean }) {
  const { people, now } = useLive();
  const [files, setFiles] = useState<{ id: string; list: FileRow[] } | null>(null);
  const [mine, setMine] = useState(0);
  const [viewer, setViewer] = useState<{ items: Viewable[]; start: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    const sb = createClient();
    void (async () => {
      const { data } = await sb.from("ticket_attachments").select("id, kind, path, duration_ms, created_by, created_at").eq("ticket_id", ticketId).order("created_at");
      const rows = data ?? [];
      const { data: signed } = rows.length ? await sb.storage.from("ticket-files").createSignedUrls(rows.map((r) => r.path as string), 3600) : { data: [] };
      if (!alive) return;
      setFiles({
        id: ticketId,
        list: rows.map((r) => ({
          id: r.id as string,
          kind: r.kind as "photo" | "voice",
          path: r.path as string,
          url: signed?.find((x) => x.path === r.path)?.signedUrl ?? null,
          durationMs: (r.duration_ms as number | null) ?? null,
          by: (r.created_by as string | null) ?? null,
          at: r.created_at as string,
        })),
      });
    })();
    return () => {
      alive = false;
    };
  }, [ticketId, version, mine]);

  // Upload into the ticket's own folder, then add the row (RLS and the storage policies check both).
  const add = async (blob: Blob, kind: "photo" | "voice", type: string, ext: string, ms?: number) => {
    const sb = createClient();
    const { data: t } = await sb.from("tickets").select("org_id").eq("id", ticketId).single();
    if (!t) throw new Error("ticket");
    const path = `${t.org_id}/${ticketId}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from("ticket-files").upload(path, blob, { contentType: type.split(";")[0], upsert: false });
    if (up.error) throw up.error;
    const { error: rowError } = await sb.from("ticket_attachments").insert({ org_id: t.org_id, ticket_id: ticketId, kind, path, duration_ms: ms ?? null });
    if (rowError) throw rowError;
  };

  const addPhotos = async (list: File[]) => {
    const ok = list.filter((f) => PHOTO_TYPES.includes(f.type)).slice(0, 6);
    if (!ok.length) return setError("Photos only (JPEG, PNG, WebP).");
    setError(null);
    try {
      for (const [i, f] of ok.entries()) {
        setBusy(`Adding photo ${i + 1} of ${ok.length}…`);
        const small = await compressImage(f);
        await add(small, "photo", small.type, small.type === "image/png" ? "png" : small.type === "image/webp" ? "webp" : "jpg");
      }
    } catch {
      setError("That didn't upload. Try again.");
    }
    setBusy(null);
    setMine((n) => n + 1);
  };

  const recorder = useRecorder(async (r) => {
    setBusy("Adding the voice note…");
    setError(null);
    try {
      await add(r.blob, "voice", r.mime, r.mime.includes("mp4") ? "m4a" : "webm", r.ms);
    } catch {
      setError("The voice note didn't upload. Try again.");
    }
    setBusy(null);
    setMine((n) => n + 1);
  });

  const list = files && files.id === ticketId ? files.list : [];
  const photos = list.filter((f) => f.kind === "photo" && f.url);
  const voices = list.filter((f) => f.kind === "voice" && f.url);
  const who = (id: string | null) => (id ? (people[id]?.name.split(" ")[0] ?? "Someone") : "Someone");

  return (
    <section className="glass-inset rounded-[20px] p-4">
      <div className="mb-2.5 flex items-baseline justify-between">
        <h3 className="text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">
          Photos &amp; voice notes{list.length ? ` · ${list.length}` : ""}
        </h3>
        {busy && <span className="font-mono text-[11px] text-ink-3">{busy}</span>}
      </div>

      {photos.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {photos.map((p, i) => (
            <button key={p.id} type="button" onClick={() => setViewer({ items: photos.map((x) => ({ src: x.url!, name: `ticket-photo-${i + 1}.jpg` })), start: i })} className="pop-in size-20 overflow-hidden rounded-xl shadow-[0_0_0_1px_rgb(16_36_31/0.1)] transition-[transform,box-shadow] hover:scale-105 hover:shadow-[0_0_0_2px_var(--color-forest-700)]" style={{ "--d": `${i * 0.04}s` } as CSSProperties} aria-label={`Photo ${i + 1} by ${who(p.by)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link */}
              <img src={p.url!} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {voices.length > 0 && (
        <ul className="mb-3 space-y-2">
          {voices.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3">
              <VoicePlayer url={v.url!} file={{ kind: "audio", path: v.path, duration_ms: v.durationMs ?? undefined }} />
              <span className="font-mono text-[10.5px] text-ink-3">
                {who(v.by)} · {formatWhen(localTime(v.at), now)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {!list.length && <p className="mb-3 text-[13px] text-ink-3">No photos or voice notes yet.</p>}

      {canAdd && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={() => picker.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-xl bg-paper/90 px-3 text-[12.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)] transition hover:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)] disabled:opacity-50">
            <IconCamera size={15} className="text-forest-700" />
            Add photos
          </button>
          <input ref={picker} type="file" accept={PHOTO_TYPES.join(",")} multiple hidden onChange={(e) => (void addPhotos([...(e.target.files ?? [])]), (e.target.value = ""))} />
          {recorder.state === "recording" ? (
            <span className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#fbe9e6] px-3 shadow-[inset_0_0_0_1px_rgb(179_38_30/0.3)]">
              <span className="size-2 rounded-full bg-breach motion-safe:animate-pulse" />
              <span className="font-mono text-[12px] text-breach">
                {Math.floor(recorder.ms / 60000)}:{String(Math.floor((recorder.ms % 60000) / 1000)).padStart(2, "0")}
              </span>
              <button type="button" onClick={recorder.cancel} className="text-[12px] text-ink-2 hover:underline">
                Cancel
              </button>
              <button type="button" onClick={recorder.stop} className="h-7 rounded-lg bg-forest-700 px-2.5 text-[12px] font-semibold text-paper">
                Done
              </button>
            </span>
          ) : (
            <button type="button" disabled={Boolean(busy)} onClick={() => void recorder.start()} className={cn("inline-flex h-9 items-center gap-2 rounded-xl bg-paper/90 px-3 text-[12.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_rgb(16_36_31/0.1)] transition hover:shadow-[inset_0_0_0_1.5px_var(--color-forest-700)] disabled:opacity-50")}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true" className="text-forest-700">
                <path d="M9 3.5h6v9.5H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7" />
              </svg>
              Record a voice note
            </button>
          )}
          {recorder.state === "denied" && <span className="self-center text-[12px] text-breach">The microphone is blocked for this site.</span>}
        </div>
      )}
      {error && <p className="mt-2 rounded-xl bg-[#fbe9e6] px-3 py-1.5 text-[12.5px] text-breach">{error}</p>}

      <Lightbox key={viewer ? `${viewer.start}-${viewer.items.length}` : "closed"} items={viewer?.items ?? null} start={viewer?.start ?? 0} onClose={() => setViewer(null)} />
    </section>
  );
}
