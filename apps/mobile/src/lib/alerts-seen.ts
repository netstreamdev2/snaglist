/**
 * When you last opened Alerts, per person, on this phone (expo-sqlite's
 * localStorage, installed in lib/supabase.ts). Only drives the unread
 * count on the bell; it's a convenience, so failures are ignored.
 */
const key = (userId: string) => `snaglist:alerts-seen:${userId}`;

export function lastSeen(userId: string): number {
  try {
    return Number(localStorage.getItem(key(userId)) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function markSeen(userId: string) {
  try {
    localStorage.setItem(key(userId), String(Date.now()));
  } catch {
    // ignore: the badge just stays
  }
}
