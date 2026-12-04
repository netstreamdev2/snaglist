import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

/**
 * App lock, for everyone: locked whenever the app starts and after a while
 * away; open only once they've unlocked it, or just signed in with their
 * password. How it opens is theirs to choose (Settings → App lock):
 *
 *   * no Snaglist PIN: the phone's own fingerprint, face or PIN
 *   * a Snaglist PIN: fingerprint or face, or that PIN
 *   * a Snaglist PIN with fingerprint off: only that PIN
 *
 * There is always a way to lock: fingerprint can only be off while there's a
 * PIN. The PIN stays on this phone, encrypted by its keystore and left out of
 * backups. Signing in with a password clears it, which is also the way back in
 * for someone who forgot it.
 */
export const PIN_LENGTH = 4;
export const MAX_MISSES = 5;

type Lock = { pin: string | null; biometrics: boolean; awayMin: number; misses: number };
const DEFAULTS: Lock = { pin: null, biometrics: true, awayMin: 1, misses: 0 };
const KEY = "snaglist.app-lock";

function read(): Lock {
  try {
    return { ...DEFAULTS, ...(JSON.parse(SecureStore.getItem(KEY) ?? "{}") as Partial<Lock>) };
  } catch {
    return DEFAULTS; // unreadable: the phone's own lock guards the app
  }
}

let lock = read();
let open = false;
let checking = false;
let leftAt: number | null = null;
let checkedAt = 0;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function setOpen(next: boolean) {
  if (open === next) return;
  open = next;
  changed();
}

/** False if the phone wouldn't keep it (nothing changes then). */
function save(next: Partial<Lock>) {
  const merged = { ...lock, ...next };
  try {
    SecureStore.setItem(KEY, JSON.stringify(merged), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  } catch {
    return false;
  }
  lock = merged;
  changed();
  return true;
}

/** Call just before signing in with a password (and closeLock() if it fails). */
export function openWithPassword() {
  save(DEFAULTS);
  setOpen(true);
}
export const closeLock = () => setOpen(false);

AppState.addEventListener("change", (state) => {
  // The system's own fingerprint or PIN screen can put the app in the background.
  if (checking) return;
  if (state === "background") leftAt = Date.now();
  if (state === "active" && leftAt) {
    if (Date.now() - leftAt > lock.awayMin * 60_000) setOpen(false);
    leftAt = null;
  }
});

/** False when the phone has no fingerprint, face or PIN set up at all. */
export async function phoneCanCheck() {
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

/** The phone's own check. With a Snaglist PIN, that PIN is the fallback instead of the phone's. */
async function askPhone(promptMessage: string, biometricsOnly: boolean) {
  if (checking) return false;
  checking = true;
  try {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: biometricsOnly ? "Use PIN" : "Cancel", disableDeviceFallback: biometricsOnly });
    return r.success;
  } catch {
    return false;
  } finally {
    checking = false;
    leftAt = null;
    checkedAt = Date.now();
  }
}

export async function unlock() {
  if (!lock.biometrics) return;
  if (await askPhone("Unlock Snaglist", lock.pin !== null)) {
    if (lock.misses) save({ misses: 0 });
    setOpen(true);
  }
}

/** Back in a locked app: ask again, unless it's only the system's own screen they just cancelled. */
export function unlockOnReturn() {
  if (Date.now() - checkedAt > 1500) void unlock();
}

/** Each try is counted before it's checked, so closing the app never buys another one. */
export function checkPin(pin: string) {
  if (lock.pin === null || lock.misses >= MAX_MISSES) return false;
  if (!save({ misses: lock.misses + 1 }) || pin !== lock.pin) return false;
  save({ misses: 0 });
  return true;
}

export function unlockWithPin(pin: string) {
  const ok = checkPin(pin);
  // Let the keypad show it was right before it goes.
  if (ok) setTimeout(() => setOpen(true), 260);
  return ok;
}

/* ── Settings ─────────────────────────────────────────────── */

/** Before the first PIN: it must be the phone's owner choosing it. */
export const confirmOwner = async () => !(await phoneCanCheck()) || askPhone("Confirm it's you", false);

/** 1111, 1234, 9876… */
export function weakPin(pin: string) {
  const steps = [...pin].slice(1).map((d, i) => Number(d) - Number(pin[i]));
  return steps.every((s) => s === steps[0] && Math.abs(s) <= 1);
}

export const savePin = (pin: string) => save({ pin, misses: 0 });
export const removePin = () => save({ pin: null, misses: 0, biometrics: true });
export const setAway = (awayMin: number) => save({ awayMin });
/** Off needs a PIN to fall back on; on needs a fingerprint or face that works. */
export async function setBiometrics(on: boolean) {
  if (on ? !(await askPhone("Turn on fingerprint or face", true)) : lock.pin === null) return false;
  return save({ biometrics: on });
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useLocked = () => useSyncExternalStore(subscribe, () => !open);
export const useLock = () => useSyncExternalStore(subscribe, () => lock);
