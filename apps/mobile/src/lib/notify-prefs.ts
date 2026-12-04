import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

/*
 * Which notifications this person wants, from public.notification_settings
 * (the console reads the same row). Alerts check these before showing;
 * the Notifications screen changes them. Anything not set uses the defaults.
 */
export type NotifyPrefs = {
  ticketAssigned: boolean;
  ticketUpdates: boolean;
  ticketNew: boolean;
  slaAlerts: boolean;
  chatDm: boolean;
  chatMention: boolean;
  chatAll: boolean;
  support: boolean;
  popup: boolean;
  emailAssigned: boolean;
  emailNew: boolean;
  emailSla: boolean;
};

export const defaults = (isAdmin: boolean): NotifyPrefs => ({
  ticketAssigned: true,
  ticketUpdates: true,
  ticketNew: isAdmin,
  slaAlerts: true,
  chatDm: true,
  chatMention: true,
  chatAll: false,
  support: true,
  popup: true,
  emailAssigned: true,
  emailNew: isAdmin,
  emailSla: true,
});

/** How many kinds of alert are on, out of how many this person can have (the email ones are counted apart). */
export function kindsOn(want: NotifyPrefs, isAdmin: boolean) {
  const keys: (keyof NotifyPrefs)[] = ["ticketAssigned", "ticketUpdates", "ticketNew", "slaAlerts", "chatDm", "chatMention", "chatAll"];
  if (isAdmin) keys.push("support");
  return { on: keys.filter((k) => want[k]).length, total: keys.length };
}

type Store = { me: string; admin: boolean; saved: Partial<NotifyPrefs> };
type State = { store: Store | null; listeners: Set<() => void> };

// Kept on globalThis so a code reload in development doesn't forget the settings or open a
// second live channel with the same name (Supabase can't add listeners to one already joined).
const G = globalThis as unknown as { __snaglistNotify?: State };
const S: State = (G.__snaglistNotify ??= { store: null, listeners: new Set() });

const emit = () => S.listeners.forEach((l) => l());

/** Starts following this person's settings (once per sign-in; live when they change on another device). */
export function followPrefs(me: string, admin: boolean) {
  if (S.store?.me === me) {
    S.store.admin = admin;
    return;
  }
  // Someone else signed in: drop the previous person's live channel.
  for (const c of supabase.getChannels()) if (c.topic.startsWith("realtime:notify-prefs:")) void supabase.removeChannel(c);
  const s: Store = { me, admin, saved: {} };
  S.store = s;
  emit();
  void supabase
    .from("notification_settings")
    .select("settings")
    .eq("user_id", me)
    .maybeSingle()
    .then(({ data }) => {
      if (S.store !== s) return;
      s.saved = (data?.settings as Partial<NotifyPrefs>) ?? {};
      emit();
    });
  supabase
    .channel(`notify-prefs:${me}:${Date.now().toString(36)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notification_settings", filter: `user_id=eq.${me}` }, (p) => {
      if (S.store !== s) return;
      s.saved = ((p.new as { settings?: Partial<NotifyPrefs> })?.settings ?? {}) as Partial<NotifyPrefs>;
      emit();
    })
    .subscribe();
}

/** The settings now (for alert handlers). */
export function prefs(): NotifyPrefs {
  return { ...defaults(S.store?.admin ?? false), ...(S.store?.saved ?? {}) };
}

/** Change one switch: shown at once, then saved (and sent to the console). */
export async function setPref(key: keyof NotifyPrefs, on: boolean): Promise<string | null> {
  const s = S.store;
  if (!s) return "Sign in first.";
  const before = s.saved;
  s.saved = { ...s.saved, [key]: on };
  emit();
  const { data, error } = await supabase.rpc("save_notification_settings", { _settings: { [key]: on } });
  if (error) {
    s.saved = before;
    emit();
    return "That setting didn't save. Check your signal.";
  }
  s.saved = (data as Partial<NotifyPrefs>) ?? s.saved;
  emit();
  return null;
}

const subscribe = (cb: () => void) => {
  S.listeners.add(cb);
  return () => {
    S.listeners.delete(cb);
  };
};

/** The settings, kept current. Pass who's signed in so they start loading (any screen can be first). */
export function useNotifyPrefs(me?: string, isAdmin = false): NotifyPrefs {
  useEffect(() => {
    if (me) followPrefs(me, isAdmin);
  }, [me, isAdmin]);
  // Read what the store hands back: React Compiler remembers anything else (the switches would stick).
  const saved = useSyncExternalStore(subscribe, () => S.store?.saved);
  const admin = useSyncExternalStore(subscribe, () => S.store?.admin ?? false);
  return { ...defaults(admin), ...saved };
}
