import * as Haptics from "expo-haptics";
import { router, Tabs } from "expo-router";
import { useEffect, useState, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TicketShape } from "@/components/tickets";
import { Icon, type IconName } from "@/components/ui";
import { notify } from "@/lib/notifications";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { code } from "@/lib/tickets";

/** The tab bar props, taken from expo-router's own Tabs (its navigation types are internal). */
type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: "Today", icon: "Overview" },
  tickets: { label: "Tickets", icon: "Ticket" },
  chat: { label: "Chat", icon: "Chat" },
  me: { label: "Me", icon: "Badge" },
};

/** The raised, ticket-shaped "new ticket" button in the middle of the bar. */
function NewTicketButton() {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const tilt = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }, { rotate: `${tilt.get()}deg` }] }));
  const W = 66;
  const H = 46;
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log a new ticket"
        onPressIn={() => !reduced && scale.set(withSpring(0.9, { damping: 14, stiffness: 300 }))}
        onPressOut={() => !reduced && scale.set(withSpring(1, { damping: 10, stiffness: 220 }))}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          if (!reduced) tilt.set(withSequence(withTiming(-7, { duration: 90 }), withSpring(0, { damping: 6, stiffness: 260 })));
          router.push("/new-ticket");
        }}
        style={{ marginTop: -20 }}
      >
        {/* Pop-in on the outer view, press spring and tilt on the inner one, so they never fight */}
        <Animated.View entering={ZoomIn.delay(300).springify().damping(12)}>
          <Animated.View style={[{ width: W, height: H, alignItems: "center", justifyContent: "center", shadowColor: color.forest950, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 8 }, style]}>
            <TicketShape width={W} height={H} fill={color.forest700} notch={7} />
            <Icon name="Plus" size={26} color={color.paper} strokeWidth={2.2} />
          </Animated.View>
        </Animated.View>
      </Pressable>
      <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, letterSpacing: 1, textTransform: "uppercase", color: color.forest800, marginTop: 10 }}>New</Text>
    </View>
  );
}

/** Sharp paper bar; a forest line slides over the active tab. */
function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const each = w / state.routes.length;
  const block = useAnimatedStyle(() => ({
    width: each,
    transform: [{ translateX: reduced ? state.index * each : withSpring(state.index * each, { damping: 18, stiffness: 180 }) }],
  }));

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ backgroundColor: color.paper, borderTopWidth: 1, borderTopColor: color.sand300, paddingBottom: insets.bottom }}>
      <Animated.View style={[{ position: "absolute", top: -1, left: 0, height: 3, backgroundColor: color.forest700 }, block]} />
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        {state.routes.map((route, i) => {
          if (route.name === "new") return <NewTicketButton key={route.key} />;
          const tab = TABS[route.name] ?? { label: route.name, icon: "Overview" as IconName };
          const active = state.index === i;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              onPress={() => {
                if (active) return;
                void Haptics.selectionAsync();
                navigateToTab(route.key);
              }}
              style={{ flex: 1, alignItems: "center", paddingTop: 10, paddingBottom: 8, gap: 4 }}
            >
              <Icon name={tab.icon} size={22} color={active ? color.forest700 : color.ink3} />
              <Text style={{ fontFamily: active ? font.monoMedium : font.mono, fontSize: 9.5, letterSpacing: 1, textTransform: "uppercase", color: active ? color.forest800 : color.ink3 }}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Live alerts on this phone (Supabase Realtime only sends rows this person
 * may read): a ticket given to you; for admins, every new ticket and
 * Snaglist support asking for access.
 */
function useLiveAlerts() {
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id;
  const isAdmin = viewer?.role === "admin";
  useEffect(() => {
    if (!orgId || !me) return;
    let channel = supabase.channel(`phone-alerts:${orgId}:${me}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, (p) => {
      const e = p.new as { kind: string; actor: string | null; ticket_id: string; detail: { number?: number; title?: string; to?: string; added?: string[] } };
      if (e.actor === me) return;
      const label = `${e.detail.number ? code(e.detail.number) : "Ticket"} · ${e.detail.title ?? ""}`;
      if (e.kind === "assigned" && (e.detail.added ?? []).includes(me)) void notify("You're on a ticket", label, { kind: "ticket", url: `/ticket/${e.ticket_id}` });
      else if (e.kind === "created" && isAdmin) void notify("New ticket logged", label, { kind: "ticket", url: `/ticket/${e.ticket_id}` });
    });
    if (isAdmin) {
      channel = channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "support_requests", filter: `org_id=eq.${orgId}` }, (p) => {
        const r = p.new as { requester_name?: string; reason?: string };
        void notify("Support is asking to look inside", `${r.requester_name ?? "Snaglist support"}: “${r.reason ?? ""}”. Tap to answer.`, { kind: "support", url: "/support" });
      });
    }
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [orgId, me, isAdmin]);
}

export default function TabsLayout() {
  useLiveAlerts();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.sand200 }, animation: "shift" }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="tickets" />
      <Tabs.Screen name="new" />
      <Tabs.Screen name="chat" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}
