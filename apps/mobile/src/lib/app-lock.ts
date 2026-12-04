import * as LocalAuthentication from "expo-local-authentication";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

/**
 * App lock, for everyone: fingerprint, face or the phone's own PIN before
 * Snaglist shows anything. Locked whenever the app starts and after a minute
 * away; open only once they've unlocked it, or just signed in with their
 * password. The phone does the checking; Snaglist never sees or stores a
 * fingerprint, face or PIN. It fails closed: if the phone can't check, the way
 * in is the password.
 */
const AWAY_MS = 60_000;

let open = false;
let checking = false;
let leftAt: number | null = null;
let checkedAt = 0;
const listeners = new Set<() => void>();

function setOpen(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

/** Call just before signing in with a password (and closeLock() if it fails). */
export const openWithPassword = () => setOpen(true);
export const closeLock = () => setOpen(false);

AppState.addEventListener("change", (state) => {
  // The system's own fingerprint or PIN screen can put the app in the background.
  if (checking) return;
  if (state === "background") leftAt = Date.now();
  if (state === "active" && leftAt) {
    if (Date.now() - leftAt > AWAY_MS) setOpen(false);
    leftAt = null;
  }
});

/** False when the phone has no fingerprint, face or PIN set up at all. */
export async function phoneCanCheck() {
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

export async function unlock() {
  if (checking) return;
  checking = true;
  try {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock Snaglist", cancelLabel: "Cancel" });
    if (r.success) setOpen(true);
  } catch {
    // Stays locked; they can try again or use their password.
  } finally {
    checking = false;
    leftAt = null;
    checkedAt = Date.now();
  }
}

/** Back in a locked app: ask again, unless it's only the system's own screen they just cancelled. */
export function unlockOnReturn() {
  if (Date.now() - checkedAt > 1500) void unlock();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useLocked = () => useSyncExternalStore(subscribe, () => !open);
