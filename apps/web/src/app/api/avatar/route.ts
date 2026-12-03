import sharp from "sharp";
import { allow } from "@/lib/server/bearer";
import { avatarCaller, avatarUrl } from "@/lib/server/avatar";

/*
 * POST /api/avatar  (multipart: photo)  → your new profile photo
 * DELETE /api/avatar                    → back to your initials
 *
 * The console sends its session cookie; the phone its own sign-in. The
 * photo is turned upright, cropped to a square around the most interesting
 * part (faces), shrunk to 384 px and saved as WebP (~30 KB), then uploaded
 * AS THE PERSON into their own folder of the private "avatars" bucket and
 * set with set_avatar() (which checks it's theirs). 6 a minute.
 */

const MAX_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const who = await avatarCaller(request);
  if (!who) return Response.json({ ok: false, error: "Sign in again." }, { status: 401 });
  if (who.support) return Response.json({ ok: false, error: "Not in a support session." }, { status: 403 });
  if (!allow(`avatar:${who.userId}`, 6)) return Response.json({ ok: false, error: "That's a lot of photos. Try again in a minute." }, { status: 429 });

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get("photo");
    file = f instanceof File ? f : null;
  } catch {
    return Response.json({ ok: false, error: "Send a photo." }, { status: 400 });
  }
  if (!file || !file.size) return Response.json({ ok: false, error: "Send a photo." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ ok: false, error: "That photo is too big (15 MB at most)." }, { status: 413 });

  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 60_000_000 })
      .rotate()
      .resize(384, 384, { fit: "cover", position: sharp.strategy.attention })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return Response.json({ ok: false, error: "That doesn't look like a photo. Try a JPEG or PNG." }, { status: 400 });
  }

  const path = `${who.userId}/${crypto.randomUUID()}.webp`;
  const { error: up } = await who.supabase.storage.from("avatars").upload(path, webp, { contentType: "image/webp", upsert: false });
  if (up) return Response.json({ ok: false, error: "Couldn't save the photo. Try again." }, { status: 502 });
  const { error: set } = await who.supabase.rpc("set_avatar", { _path: path });
  if (set) return Response.json({ ok: false, error: set.message }, { status: 400 });
  return Response.json({ ok: true, url: avatarUrl(who.userId, path) });
}

export async function DELETE(request: Request) {
  const who = await avatarCaller(request);
  if (!who) return Response.json({ ok: false, error: "Sign in again." }, { status: 401 });
  if (who.support) return Response.json({ ok: false, error: "Not in a support session." }, { status: 403 });
  const { error } = await who.supabase.rpc("clear_avatar");
  if (error) return Response.json({ ok: false, error: error.message }, { status: 400 });
  return Response.json({ ok: true });
}
