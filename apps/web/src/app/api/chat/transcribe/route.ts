import { allow } from "@/lib/server/bearer";
import { personFromPhone, personFromSession } from "@/lib/server/ai/context";
import { transcribe } from "@/lib/server/transcribe";

/*
 * POST /api/chat/transcribe  { path }  (the phone adds its Bearer sign-in)
 *
 * Writes out a voice note in chat. The console sends its session cookie;
 * the phone its own sign-in. Everything is read as that person, so
 * row-level security decides: if they can't see the conversation, they
 * can't find the message or download the audio. Done once per voice note
 * and kept (save_chat_transcript, which only this server can call), so the
 * second person to tap gets it instantly. Support sessions can't (it writes).
 * 10 a minute per person.
 */

const PATH = /^([0-9a-f-]{36})\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[^/]{1,200}$/i;
const MAX_BYTES = 10 * 1024 * 1024;

type Saved = { path: string; language: string | null; body: string; english: string | null };

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "That request wasn't readable." }, { status: 400 });
  }
  const path = typeof body.path === "string" ? body.path : "";
  const match = PATH.exec(path);
  if (!match) return Response.json({ ok: false, error: "That isn't a voice note." }, { status: 400 });

  const person = request.headers.get("authorization") ? await personFromPhone(request, match[1]) : await personFromSession();
  if ("error" in person) return Response.json({ ok: false, error: person.status === 403 && !request.headers.get("authorization") ? "Transcripts aren't available here." : person.error }, { status: person.status });
  if (!path.startsWith(`${person.orgId}/`)) return Response.json({ ok: false, error: "That voice note isn't in your workspace." }, { status: 403 });
  const sb = person.supabase;

  // Already written out? Everyone gets the same one.
  const { data: done } = await sb.from("chat_transcripts").select("path, language, body, english").eq("path", path).limit(1).maybeSingle();
  if (done) return Response.json({ ok: true, transcript: done as Saved });

  // The message, read as this person: no row means they can't see it.
  const { data: msg } = await sb.from("chat_messages").select("id, files, deleted_at").contains("files", JSON.stringify([{ path, kind: "audio" }])).is("deleted_at", null).limit(1).maybeSingle();
  if (!msg) return Response.json({ ok: false, error: "That voice note isn't there any more." }, { status: 404 });

  if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) return Response.json({ ok: false, error: "Transcripts aren't set up yet." }, { status: 503 });
  if (!allow(`transcribe:${person.userId}`, 10)) return Response.json({ ok: false, error: "That's a lot at once. Try again in a minute." }, { status: 429 });

  const { data: audio, error } = await sb.storage.from("chat-files").download(path);
  if (error || !audio) return Response.json({ ok: false, error: "Couldn't fetch the voice note. Try again." }, { status: 502 });
  if (audio.size > MAX_BYTES) return Response.json({ ok: false, error: "That voice note is too long to write out." }, { status: 413 });
  const file = ((msg.files as { path: string; mime?: string }[]) ?? []).find((f) => f.path === path);
  const mime = audio.type && audio.type.startsWith("audio/") ? audio.type : (file?.mime ?? "audio/mp4");

  const t = await transcribe(audio, mime);
  if (!t) return Response.json({ ok: false, error: "Snag AI couldn't make out that voice note. Try again." }, { status: 502 });

  // Keep it for everyone (only this server holds the key). If saving fails, the asker still gets it.
  const key = process.env.EMAIL_DISPATCH_KEY;
  if (key) {
    const { data: saved } = await sb.rpc("save_chat_transcript", { _key: key, _path: path, _language: t.language, _body: t.body, _english: t.english, _provider: t.provider });
    if (saved) return Response.json({ ok: true, transcript: saved as Saved });
  }
  return Response.json({ ok: true, transcript: { path, language: t.language, body: t.body, english: t.english } satisfies Saved });
}
