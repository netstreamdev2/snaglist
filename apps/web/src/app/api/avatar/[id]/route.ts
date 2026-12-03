import { avatarCaller } from "@/lib/server/avatar";

/*
 * GET /api/avatar/<person id>?v=…  → their photo (image/webp)
 *
 * Read as the person asking: the profile row and the file are only
 * visible to teammates (and support with access), so anyone else gets 404.
 * The ?v= changes with every new photo, so the answer can be cached
 * privately for a day.
 */

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function GET(request: Request, ctx: RouteContext<"/api/avatar/[id]">) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return new Response(null, { status: 404 });
  const who = await avatarCaller(request);
  if (!who) return new Response(null, { status: 401 });

  const { data: profile } = await who.supabase.from("profiles").select("avatar_path").eq("id", id).maybeSingle();
  const path = profile?.avatar_path as string | null | undefined;
  if (!path) return new Response(null, { status: 404 });
  const { data: file, error } = await who.supabase.storage.from("avatars").download(path);
  if (error || !file) return new Response(null, { status: 404 });

  return new Response(file, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
