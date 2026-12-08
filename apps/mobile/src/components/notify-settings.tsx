import * as Haptics from "@/lib/haptics";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { setPref, useNotifyPrefs, type NotifyPrefs } from "@/lib/notify-prefs";
import { color, font } from "@/lib/theme";
import { Icon, type IconName } from "./ui";

/** A sharp switch: a square knob that slides across a sharp track. Never a pill. */
export function SquareSwitch({ on }: { on: boolean }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    x.set(reduced ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: 180, easing: Easing.out(Easing.cubic) }));
  }, [on, reduced, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * 22 }] }));
  return (
    <View style={{ width: 48, height: 26, padding: 3, borderWidth: 1, borderColor: on ? color.forest700 : color.sand400, backgroundColor: on ? color.forest700 : color.sand200, borderRadius: 8 }}>
      <Animated.View style={[{ width: 18, height: 18, backgroundColor: on ? color.paper : color.ink3, borderRadius: 6 }, knob]} />
    </View>
  );
}

type Item = { key: keyof NotifyPrefs; icon: IconName; label: string; hint: string };

const GROUPS: { title: string; admin?: boolean; items: Item[] }[] = [
  {
    title: "Tickets",
    items: [
      { key: "ticketAssigned", icon: "People", label: "Put on a ticket", hint: "Someone adds you to a ticket" },
      { key: "ticketUpdates", icon: "Ticket", label: "Changes to my tickets", hint: "Status, priority, photos and voice notes" },
      { key: "ticketNew", icon: "Plus", label: "Every new ticket", hint: "Anyone logs a ticket in the workspace" },
      { key: "slaAlerts", icon: "Timer", label: "SLA warnings", hint: "A ticket you're on is about to breach, or has (admins: any ticket)" },
    ],
  },
  {
    title: "Chat",
    items: [
      { key: "chatDm", icon: "Chat", label: "Direct messages", hint: "Someone messages you" },
      { key: "chatMention", icon: "At", label: "@mentions and @here", hint: "Someone mentions you in a channel" },
      { key: "chatAll", icon: "Hash", label: "Every channel message", hint: "Everything in #general, #support, #field, #dev" },
    ],
  },
  {
    title: "Email",
    items: [
      { key: "emailAssigned", icon: "Mail", label: "Put on a ticket", hint: "An email with the ticket, its SLA and who's on it" },
      { key: "emailNew", icon: "Mail", label: "Every new ticket", hint: "An email whenever anyone logs a ticket" },
      { key: "emailSla", icon: "Mail", label: "SLA about to breach or breached", hint: "For tickets you're on (admins: breaches on any ticket)" },
    ],
  },
  { title: "Admin", admin: true, items: [{ key: "support", icon: "Shield", label: "Support asking for access", hint: "Snaglist support asks to look inside" }] },
  { title: "While the app is open", items: [{ key: "popup", icon: "Bell", label: "Pop-up banner", hint: "Slides in at the top. Off: alerts go straight to the notification tray" }] },
];

/** Which notifications you get, on this phone and the console (saved to your account). */
export function NotifySettings({ me, isAdmin }: { me: string | undefined; isAdmin: boolean }) {
  const want = useNotifyPrefs(me, isAdmin);
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={{ gap: 4 }}>
      {GROUPS.filter((g) => !g.admin || isAdmin).map((g) => (
        <View key={g.title}>
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.1, color: color.ink3, textTransform: "uppercase", marginTop: 10, marginBottom: 4 }}>{g.title}</Text>
          {g.items.map((it) => {
            const on = want[it.key];
            return (
              <Pressable
                key={it.key}
                onPress={async () => {
                  void Haptics.selectionAsync();
                  setError(await setPref(it.key, !on));
                }}
                accessibilityRole="switch"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${it.label}. ${it.hint}`}
                style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8, borderTopWidth: 1, borderTopColor: color.sand200 }, pressed && { backgroundColor: color.sand50 }]}
              >
                <View style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", backgroundColor: on ? color.forest50 : color.sand100, borderRadius: 11 }}>
                  <Icon name={it.icon} size={18} color={on ? color.forest700 : color.ink3} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>{it.label}</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3 }}>{it.hint}</Text>
                </View>
                <SquareSwitch on={on} />
              </Pressable>
            );
          })}
        </View>
      ))}
      {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach, marginTop: 6 }}>{error}</Text>}
    </View>
  );
}
