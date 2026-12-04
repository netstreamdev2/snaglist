import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

/*
 * This person's preferences, from public.user_preferences (the console
 * reads and writes the same row): on the phone, the start tab, motion and
 * vibration. Saved through save_user_preferences(), which only keeps known
 * values. Kept on globalThis so a code reload doesn't open a second live
 * channel with the same name.
 */
export type UserPrefs = { motion: "system" | "reduced"; startTab: "index" | "tickets" | "chat"; haptics: boolean; startPage?: string; chatEnter?: string };
const DEFAULTS: UserPrefs = { motion: "system", startTab: "index", haptics: true };

type State = { me: string | null; saved: Partial<UserPrefs>; loaded: boolean; listeners: Set<() => void> };
const G = globalThis as unknown as { __snaglistUserPrefs?: State };
const S: State = (G.__snaglistUserPrefs ??= { me: null, saved: {}, loaded: false, listeners: new Set() });

const emit = () => S.listeners.forEach((l) => l());

export function followUserPrefs(me: string) {
  if (S.me === me) return;
  for (const c of supabase.getChannels()) if (c.topic.startsWith("realtime:user-prefs:")) void supabase.removeChannel(c);
  S.me = me;
  S.saved = {};
  S.loaded = false;
  emit();
  void supabase
    .from("user_preferences")
    .select("prefs")
    .eq("user_id", me)
    .maybeSingle()
    .then(({ data }) => {
      if (S.me !== me) return;
      S.saved = (data?.prefs as Partial<UserPrefs>) ?? {};
      S.loaded = true;
      emit();
    });
  supabase
    .channel(`user-prefs:${me}:${Date.now().toString(36)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "user_preferences", filter: `user_id=eq.${me}` }, (p) => {
      if (S.me !== me) return;
      S.saved = ((p.new as { prefs?: Partial<UserPrefs> })?.prefs ?? {}) as Partial<UserPrefs>;
      emit();
    })
    .subscribe();
}

export const userPrefs = (): UserPrefs => ({ ...DEFAULTS, ...S.saved });

export async function setUserPref<K extends keyof UserPrefs>(key: K, value: UserPrefs[K]): Promise<string | null> {
  if (!S.me) return "Sign in first.";
  const before = S.saved;
  S.saved = { ...S.saved, [key]: value };
  emit();
  const { data, error } = await supabase.rpc("save_user_preferences", { _prefs: { [key]: value } });
  if (error) {
    S.saved = before;
    emit();
    return "That didn't save. Check your signal.";
  }
  S.saved = (data as Partial<UserPrefs>) ?? S.saved;
  emit();
  return null;
}

const subscribe = (cb: () => void) => {
  S.listeners.add(cb);
  return () => {
    S.listeners.delete(cb);
  };
};

// React Compiler remembers anything that doesn't come from a hook's return value, so these read what the store hands back.
export const useUserPrefsLoaded = () => useSyncExternalStore(subscribe, () => S.loaded);

export function useUserPrefs(me?: string): UserPrefs {
  useEffect(() => {
    if (me) followUserPrefs(me);
  }, [me]);
  const saved = useSyncExternalStore(subscribe, () => S.saved);
  return { ...DEFAULTS, ...saved };
}
