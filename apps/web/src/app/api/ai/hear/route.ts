import { allow } from "@/lib/server/bearer";
import { personFromPhone, personFromSession } from "@/lib/server/ai/context";
import { transcribe } from "@/lib/server/transcribe";

/*
 * POST /api/ai/hear  (multipart: audio, orgId?)  → what you said to Snag AI
 *
 * Speak instead of typing: the console sends its session cookie, the phone
 * its own sign-in plus the workspace id (checked the same way as /api/ai).
 * The recording is transcribed by the same code as chat voice notes and
 * never kept: it isn't uploaded anywhere, only read once and dropped. The
 * app shows what was heard, then asks Snag AI with it. One minute at most,
 * 20 a minute per person.
 */

const MAX_BYTES = 6 * 1024 * 1024;

export async function POST(request: Request) {
  if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) return Response.json({ ok: false, error: "Snag AI isn't set up yet." }, { status: 503 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ ok: false, error: "Send a recording." }, { status: 400 });
  }
  const person = request.headers.get("authorization") ? await personFromPhone(request, form.get("orgId")) : await personFromSession();
  if ("error" in person) return Response.json({ ok: false, error: person.error }, { status: person.status });
  if (!allow(`ai-hear:${person.userId}`, 20)) return Response.json({ ok: false, error: "That's a lot at once. Give it a minute." }, { status: 429 });

  const audio = form.get("audio");
  if (!(audio instanceof File) || !audio.size) return Response.json({ ok: false, error: "Send a recording." }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ ok: false, error: "That's too long. Keep it under a minute." }, { status: 413 });
  // Phones don't always label the file: go by its name then (m4a from the phone, webm from browsers).
  const typed = audio.type.split(";")[0]!.toLowerCase();
  const mime = typed && typed !== "application/octet-stream" ? typed : /\.(m4a|mp4|aac)$/i.test(audio.name) ? "audio/mp4" : "audio/webm";
  if (!/^audio\/(webm|ogg|mp4|m4a|x-m4a|aac|mpeg|wav|x-wav|3gpp)$/.test(mime)) return Response.json({ ok: false, error: "That recording isn't a format I can read." }, { status: 415 });

  const heard = await transcribe(audio, mime);
  if (!heard) return Response.json({ ok: false, error: "I couldn't hear that just now. Try again, or type it." }, { status: 502 });
  if (!heard.body.trim()) return Response.json({ ok: false, error: "I didn't catch anything. Try again a little closer to the mic." }, { status: 422 });
  return Response.json({ ok: true, text: heard.body.trim(), english: heard.english?.trim() || null, language: heard.language });
}
