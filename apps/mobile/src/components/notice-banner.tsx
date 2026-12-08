import { prefs } from "@/lib/notify-prefs";
import * as Haptics from "@/lib/haptics";
import * as Notifications from "expo-notifications";
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { Easing, SlideInUp, SlideOutUp, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KITS, type Kit } from "@/lib/kits";
import type { NoticeData } from "@/lib/notifications";
import { color, font } from "@/lib/theme";
import { Icon, type IconName } from "./ui";

type Notice = { id: string; title: string; body: string; data: NoticeData };

const kindKit: Record<NonNullable<NoticeData["kind"]>, { kit: Kit; icon: IconName }> = {
  support: { kit: KITS[2]!, icon: "Shield" },
  ticket: { kit: KITS[1]!, icon: "Alert" },
  test: { kit: KITS[0]!, icon: "Bell" },
  chat: { kit: KITS[4]!, icon: "Chat" },
  sla: { kit: KITS[5]!, icon: "Timer" },
};

/** Opens what a notification is about, once (a tap that started the app can be reported twice). */
let opened = "";
function openNotice(r: Notifications.NotificationResponse) {
  const id = r.notification.request.identifier;
  const url = (r.notification.request.content.data as NoticeData | undefined)?.url;
  if (!url || id === opened) return;
  opened = id;
  Notifications.clearLastNotificationResponse();
  router.push(url as Href);
}

/** True when a notification opened a screen in this launch (so "Open on" doesn't replace it). */
export const openedFromNotice = () => opened !== "";

/**
 * Our own notification banner, shown while the app is open: a band drops
 * in from the top in the notice's kit, with a draining line for the time
 * it stays. Tap to open what it's about; swipe-free, it leaves by itself.
 */
export function NoticeBannerHost() {
  const insets = useSafeAreaInsets();
  const [notice, setNotice] = useState<Notice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const life = useSharedValue(1);

  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((n) => {
      // Off in Me → Notifications: no pop-up while the app is open (it still goes to the tray).
      if (!prefs().popup) return;
      const c = n.request.content;
      if ((c.data as NoticeData | undefined)?.push) return;
      setNotice({ id: n.request.identifier, title: c.title ?? "Snaglist", body: c.body ?? "", data: (c.data ?? {}) as NoticeData });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    });
    // Tapping a system notification opens what it's about.
    const tap = Notifications.addNotificationResponseReceivedListener(openNotice);
    // Tapped while Snaglist was closed: it's what opened the app.
    const first = Notifications.getLastNotificationResponse();
    if (first) openNotice(first);
    return () => {
      sub.remove();
      tap.remove();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    life.set(1);
    life.set(withTiming(0, { duration: 5200, easing: Easing.linear }));
    timer.current = setTimeout(() => setNotice(null), 5200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [notice, life]);

  const drain = useAnimatedStyle(() => ({ transform: [{ scaleX: life.get() }] }));

  if (!notice) return null;
  const { kit, icon } = kindKit[notice.data.kind ?? "test"];

  return (
    <Animated.View
      key={notice.id}
      entering={SlideInUp.duration(340).easing(Easing.out(Easing.cubic))}
      exiting={SlideOutUp.duration(240).easing(Easing.in(Easing.cubic))}
      style={{ position: "absolute", left: 10, right: 10, top: insets.top + 6, zIndex: 100, elevation: 12, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}
    >
      <Pressable
        onPress={() => {
          setNotice(null);
          if (notice.data.url) router.push(notice.data.url as Href);
        }}
        style={{ flexDirection: "row", backgroundColor: color.forest950, borderRadius: 18, overflow: "hidden" }}
        accessibilityRole="alert"
      >
        <View style={{ width: 54, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={22} color={kit.fg} />
        </View>
        <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 11 }}>
          <Text style={{ fontFamily: font.uiBlack, fontSize: 14, letterSpacing: 0.3, textTransform: "uppercase", color: color.paper }}>
            {notice.title}
          </Text>
          <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.onDark2, marginTop: 2 }}>
            {notice.body}
          </Text>
        </View>
      </Pressable>
      <View style={{ height: 3, backgroundColor: color.forest900, borderRadius: 1.5 }}>
        <Animated.View style={[{ height: 3, backgroundColor: kit.bg, transformOrigin: "left", borderRadius: 1.5 }, drain]} />
      </View>
    </Animated.View>
  );
}
