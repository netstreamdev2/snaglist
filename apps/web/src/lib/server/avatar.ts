import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { personFromBearer } from "@/lib/server/bearer";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

/**
 * Who's asking, for the avatar routes: the console's session cookie, or the
 * phone's own sign-in (Bearer). Either way a Supabase client acting as that
 * person, so row-level security decides what they may read or write.
 * `support` is set during a support session (read only: no uploads).
 */
export async function avatarCaller(request: Request): Promise<{ userId: string; supabase: SupabaseClient; support: boolean } | null> {
  if (request.headers.get("authorization")) {
    const p = await personFromBearer(request);
    return p ? { ...p, support: false } : null;
  }
  const viewer = await getViewer().catch(() => null);
  if (!viewer?.id) return null;
  return { userId: viewer.id, supabase: await createClient(), support: Boolean(viewer.support) };
}

/** The address both apps show a person's photo from: stable per photo, so it caches. */
export const avatarUrl = (userId: string, path: string | null | undefined) => (path ? `/api/avatar/${userId}?v=${path.split("/")[1]!.slice(0, 8)}` : null);
