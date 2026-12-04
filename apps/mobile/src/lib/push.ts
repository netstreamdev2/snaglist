import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import { askPermission, ensureChannel, notify, permission, type NoticeData } from "./notifications";
import { supabase } from "./supabase";

/**
 * Server push: alerts that arrive with Snaglist closed. The database sends
 * them (supabase/migrations/20261203150000_push_notifications.sql) to every
 * phone registered here, by the person's own notification settings.
 *
 * While the app is open its live alerts show in our banner and the push is
 * held back; in the background only the push shows. Never both.
 */
let token: string | null = null;

/** Ties this phone to whoever is signed in. Safe to call on every launch. */
export async function registerPush(ask = true) {
  try {
    if (!Device.isDevice) return;
    await ensureChannel();
    let perm = await permission();
    if (perm === "undetermined" && ask) perm = await askPermission();
    if (perm !== "granted") return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!projectId) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc("save_push_token", { _token: data, _platform: Platform.OS === "ios" ? "ios" : "android" });
    token = error ? null : data;
    if (error) console.warn("Push isn't on for this phone:", error.message);
  } catch (e) {
    // No Google Play services, offline, or a build without Firebase: live alerts still work.
    console.warn("Push isn't on for this phone:", e instanceof Error ? e.message : e);
  }
}

/** Signing out: this phone stops getting that person's alerts. Never holds up signing out for long. */
export async function dropPush() {
  const mine = token;
  token = null;
  if (!mine) return;
  await Promise.race([supabase.rpc("drop_push_token", { _token: mine }), new Promise((r) => setTimeout(r, 2500))]);
}

/** A live alert, unless the app is in the background and the push is already covering it. */
export function alertLive(title: string, body: string, data: NoticeData = {}) {
  if (token && AppState.currentState !== "active") return;
  void notify(title, body, data);
}
