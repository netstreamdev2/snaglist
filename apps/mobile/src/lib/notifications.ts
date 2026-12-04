import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";

/**
 * Notifications. In the background they arrive as normal system
 * notifications (Snaglist icon, forest colour, our "snaglist" channel).
 * While the app is open, the system banner is held back and our own
 * in-app banner shows instead (components/notice-banner.tsx); the
 * notification still goes to the tray.
 */
export const CHANNEL = "snaglist";

Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const open = AppState.currentState === "active";
    // A server push while the app is open: the live alert is already showing it.
    if (open && (n.request.content.data as NoticeData | undefined)?.push) return { shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: false };
    return { shouldPlaySound: !open, shouldSetBadge: false, shouldShowBanner: !open, shouldShowList: true };
  },
});

/** Android needs the channel before it will ask for permission (Android 13+). */
export async function ensureChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Snaglist",
    description: "Tickets, jobs, SLAs and support access",
    // eslint-disable-next-line import/namespace -- exported via expo-notifications' type re-exports; TypeScript resolves it
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 90, 70, 90],
    lightColor: "#1a4f43",
  });
}

export type Permission = "granted" | "denied" | "undetermined";

export async function permission(): Promise<Permission> {
  const { status } = await Notifications.getPermissionsAsync();
  return status as Permission;
}

export async function askPermission(): Promise<Permission> {
  await ensureChannel();
  const current = await permission();
  if (current === "granted") return current;
  const { status } = await Notifications.requestPermissionsAsync();
  return status as Permission;
}

export type NoticeData = { kind?: "support" | "ticket" | "test" | "chat" | "sla"; url?: string; kit?: string; /** Sent by the server (lib/push.ts), not by this phone. */ push?: boolean };

/** Shows a notification on this phone now (background: system; foreground: our banner). */
export async function notify(title: string, body: string, data: NoticeData = {}) {
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data, color: "#1a4f43" },
    trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
  });
}
