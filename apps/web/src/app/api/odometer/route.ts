import { allow, personFromBearer } from "@/lib/server/bearer";

/*
 * Reads the odometer from a photo of a dashboard with AI: Gemini first,
 * OpenAI if Gemini fails. Only the odometer (total distance, "ODO"),
 * never the speedometer, trip meters, fuel range or clock. The person
 * always confirms the number on the phone before it's saved.
 *
 * Keys live only on the server (GEMINI_API_KEY, OPENAI_API_KEY, optional
 * GEMINI_MODEL / OPENAI_MODEL). Without them this answers 503 and the
 * phone falls back to reading the photo on the device.
 */

type Reading = { km: number | null; confidence: number; provider: "gemini" | "openai" };

const PROMPT = `You are reading a photo of a vehicle's instrument cluster for a mileage log.
Find ONLY the odometer: the vehicle's total distance (often labelled ODO or TOTAL, shown in km, usually a 5–7 digit number).
Ignore the speedometer and its dial numbers, tachometer, trip meters (TRIP A/B, TRIP), fuel range, temperature, clock and dates.
Answer with JSON only: {"odometer_km": <number or null if you cannot see the odometer clearly>, "confidence": <0 to 1>}.`;

function parse(text: string): { km: number | null; confidence: number } | null {
  try {
    const j = JSON.parse(text.replace(/^```(json)?|```$/g, "").trim());
    const km = j.odometer_km === null || j.odometer_km === undefined ? null : Number(String(j.odometer_km).replace(/[^\d.]/g, ""));
    if (km !== null && (!Number.isFinite(km) || km < 0 || km > 9_999_999)) return { km: null, confidence: 0 };
    return { km, confidence: Math.max(0, Math.min(1, Number(j.confidence) || 0)) };
  } catch {
    return null;
  }
}

/*
 * Speed (measured 2026-11-28 on a cluttered dash): Gemini 3.5 Flash with
 * low thinking reads it in about 2 s; the default (high) thinking took 2 to
 * 4 minutes while Google was busy, with the same answer. So: 3.5 Flash
 * with low thinking first; if it hasn't answered in 4 s (or fails), Flash-Lite
 * starts too and the first clear reading wins. Twelve seconds in all,
 * then OpenAI, then the phone reads it itself.
 */
const HEDGE_MS = 4_000;
const GEMINI_BUDGET_MS = 12_000;

async function gemini(image: string, mime: string): Promise<Reading | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const models = [...new Set([process.env.GEMINI_MODEL, "gemini-3.5-flash", "gemini-3.1-flash-lite"].filter((m): m is string => Boolean(m)))];
  const stop = new AbortController();
  const budget = setTimeout(() => stop.abort(), GEMINI_BUDGET_MS);
  let hedge: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Reading | null>((resolve) => {
      let next = 0;
      let pending = 0;
      let unclear: Reading | null = null;
      const launch = () => {
        const model = models[next++];
        if (!model) return;
        pending++;
        void geminiWith(model, key, image, mime, stop.signal)
          .catch(() => null)
          .then((r) => {
            pending--;
            if (r && r.km !== null) return resolve(r);
            if (r) unclear = r;
            // This one failed or couldn't see it: start the next now rather than waiting for the hedge.
            if (next < models.length) launch();
            else if (pending === 0) resolve(unclear);
          });
      };
      launch();
      hedge = setTimeout(() => {
        if (next < models.length) launch();
      }, HEDGE_MS);
      stop.signal.addEventListener("abort", () => resolve(unclear));
    });
  } finally {
    clearTimeout(budget);
    clearTimeout(hedge);
    stop.abort();
  }
}

async function geminiWith(model: string, key: string, image: string, mime: string, signal: AbortSignal): Promise<Reading | null> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: image } }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0, thinkingConfig: { thinkingLevel: "low" } },
    }),
    signal,
  });
  if (!res.ok) return null;
  const j = await res.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  const r = parse(text);
  return r ? { ...r, provider: "gemini" } : null;
}

async function openai(image: string, mime: string): Promise<Reading | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: `data:${mime};base64,${image}` } }] }],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const j = await res.json();
  const r = parse(j?.choices?.[0]?.message?.content ?? "");
  return r ? { ...r, provider: "openai" } : null;
}

export async function POST(request: Request) {
  if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) return Response.json({ error: "AI reading isn't set up yet." }, { status: 503 });
  const person = await personFromBearer(request);
  if (!person) return Response.json({ error: "Sign in again." }, { status: 401 });
  // Members only: the person must belong to a workspace (read through row-level security).
  const { data: member } = await person.supabase.from("memberships").select("org_id").eq("user_id", person.userId).limit(1).maybeSingle();
  if (!member) return Response.json({ error: "Not in a workspace." }, { status: 403 });
  if (!allow(`odo:${person.userId}`, 12)) return Response.json({ error: "Too many photos at once. Try again in a minute." }, { status: 429 });

  let body: { image?: unknown; mime?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send a photo." }, { status: 400 });
  }
  const image = typeof body.image === "string" ? body.image : "";
  const mime = body.mime === "image/png" ? "image/png" : "image/jpeg";
  if (!image || image.length > 8_000_000 || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 200))) return Response.json({ error: "Send a JPEG or PNG photo." }, { status: 400 });

  const reading = (await gemini(image, mime).catch(() => null)) ?? (await openai(image, mime).catch(() => null));
  if (!reading) return Response.json({ error: "The AI couldn't read that photo." }, { status: 502 });
  return Response.json(reading);
}
