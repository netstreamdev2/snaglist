import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

/**
 * Supabase for the phone app. Only the publishable key ships in the app;
 * row-level security in the database decides what each person may see or
 * change, exactly as on the web. The session is kept in expo-sqlite's
 * localStorage (Expo's recommended store for Supabase).
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in apps/mobile/.env.local");

export const supabase = createClient(url, key, {
  auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Refresh the session only while the app is in the foreground.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

let channelSeq = 0;
/**
 * A Realtime channel name that's unique in this app. supabase.channel(name)
 * hands back an existing channel with the same name, and adding listeners to
 * one that's already subscribed throws. Pushed screens can be open twice
 * (ticket → sign-off → ticket), so every screen names its channel through this.
 */
export const topic = (name: string) => `${name}:${++channelSeq}`;
