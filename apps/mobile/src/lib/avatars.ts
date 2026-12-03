import { useEffect, useSyncExternalStore } from "react";
import { File } from "expo-file-system";
import { AppState } from "react-native";
import { supabase } from "./supabase";
import { API_URL } from "./trips";

/*
 * Profile photos on the phone. Which people have one comes straight from
 * `profiles` (RLS: only teammates); the picture itself from the web app's
 * /api/avatar/<id>?v=… with the phone's own sign-in, so the private bucket
 * stays private. The ?v= changes with every new photo, so expo-image can
 * keep it on disk under a stable key (token refreshes don't refetch it).
 */

let versions: Record<string, string> = {};
let token: string | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

const versionOf = (path: string) => path.split("/")[1]?.slice(0, 8) ?? "";

/** Re-read who has a photo (after your own change, or when the app wakes). */
export async function refreshAvatars() {
  const [{ data: s }, { data }] = await Promise.all([supabase.auth.getSession(), supabase.from("profiles").select("id, avatar_path").not("avatar_path", "is", null)]);
  token = s.session?.access_token ?? null;
  const next: Record<string, string> = {};
  for (const r of data ?? []) if (r.avatar_path) next[r.id as string] = versionOf(r.avatar_path as string);
  versions = next;
  emit();
}

/** Keep the store fresh while signed in (mount once, in the signed-in layout). */
export function useAvatarsLive(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    void refreshAvatars();
    const auth = supabase.auth.onAuthStateChange((_e, next) => {
      const t = next?.access_token ?? null;
      if (t !== token) {
        token = t;
        emit();
      }
    });
    const app = AppState.addEventListener("change", (s) => s === "active" && void refreshAvatars());
    return () => {
      auth.data.subscription.unsubscribe();
      app.remove();
      versions = {};
      emit();
    };
  }, [userId]);
}

let snapshot: { versions: Record<string, string>; token: string | null } = { versions, token };
const read = () => (snapshot.versions === versions && snapshot.token === token ? snapshot : (snapshot = { versions, token }));

/** The photo source for a person (expo-image), or null for initials. */
export function useAvatar(id: string | undefined) {
  const s = useSyncExternalStore(subscribe, read, read);
  const v = id ? s.versions[id] : undefined;
  if (!id || !v || !s.token) return null;
  return { uri: `${API_URL}/api/avatar/${id}?v=${v}`, headers: { Authorization: `Bearer ${s.token}` }, cacheKey: `avatar:${id}:${v}` };
}

/** Upload a new photo of yourself (the server crops it square and shrinks it). Null = done, else what went wrong. */
export async function uploadAvatar(file: { uri: string; mimeType?: string | null; fileName?: string | null }): Promise<string | null> {
  return send("POST", () => {
    const form = new FormData();
    // Expo's fetch takes expo-file-system Files in a form (not React Native's { uri } parts).
    form.append("photo", new File(file.uri), file.fileName ?? "photo.jpg");
    return form;
  });
}

/** Back to your initials. */
export const removeAvatar = () => send("DELETE");

async function send(method: "POST" | "DELETE", body?: () => FormData): Promise<string | null> {
  try {
    for (const force of [false, true]) {
      const { data } = force ? await supabase.auth.refreshSession() : await supabase.auth.getSession();
      const t = data.session?.access_token;
      if (!t) return "Sign in again.";
      const res = await fetch(`${API_URL}/api/avatar`, { method, headers: { Authorization: `Bearer ${t}` }, body: body?.() });
      if (res.status === 401 && !force) continue;
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) return json?.error ?? "That didn't work. Try again.";
      await refreshAvatars();
      return null;
    }
    return "Sign in again.";
  } catch {
    return "Couldn't reach Snaglist. Check your connection.";
  }
}
