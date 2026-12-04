import { useUserPrefs, useUserPrefsLoaded } from "@/lib/user-prefs";
import { followPrefs, prefs } from "@/lib/notify-prefs";
import { mentionedIds, nameIndex } from "@/lib/chat-core";
import { channelInfo, chatPeople, isOpenChat } from "@/lib/chat-mobile";
import * as Haptics from "@/lib/haptics";
import { router, Tabs } from "expo-router";
import { useEffect, useState, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TicketShape } from "@/components/tickets";
import { Icon, type IconName } from "@/components/ui";
import { openedFromNotice } from "@/components/notice-banner";
import { alertLive, registerPush } from "@/lib/push";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { code, STATUS } from "@/lib/tickets";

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
 * may read), each one only if the person's notification settings allow it
 * (Me → Notifications; the same settings as the console):
 *   tickets: put on one · changes to yours · every new ticket
 *   chat: direct messages · @mentions and @here · every channel message
 *   admins: Snaglist support asking for access
 */
function useLiveAlerts() {
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id;
  const isAdmin = viewer?.role === "admin";
  useEffect(() => {
    if (me) followPrefs(me, isAdmin);
  }, [me, isAdmin]);
  // Alerts with the app closed: this phone now belongs to this person.
  useEffect(() => {
    if (me) void registerPush();
  }, [me]);
  useEffect(() => {
    if (!orgId || !me) return;
    let channel = supabase.channel(topic(`phone-alerts:${orgId}:${me}`)).on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, (p) => {
      const e = p.new as { kind: string; actor: string | null; ticket_id: string; detail: { number?: number; title?: string; to?: string; added?: string[]; reopened?: boolean; body?: string } };
      if (e.actor === me) return;
      const want = prefs();
      const label = `${e.detail.number ? code(e.detail.number) : "Ticket"} · ${e.detail.title ?? ""}`;
      const url = `/ticket/${e.ticket_id}`;
      if (e.kind === "assigned" && (e.detail.added ?? []).includes(me)) {
        if (want.ticketAssigned) alertLive("You're on a ticket", label, { kind: "ticket", url });
        return;
      }
      if (e.kind === "created") {
        if (want.ticketNew) alertLive("New ticket logged", label, { kind: "ticket", url });
        return;
      }
      // SLA about to breach, or breached (raised by the database's SLA check every minute):
      // admins hear about every ticket, everyone else about tickets they're on.
      if (e.kind === "sla_risk" || e.kind === "sla_breached") {
        if (!want.slaAlerts) return;
        const say = () =>
          alertLive(
            e.kind === "sla_risk" ? `${e.detail.number ? code(e.detail.number) : "A ticket"} is about to breach` : `${e.detail.number ? code(e.detail.number) : "A ticket"} has breached its SLA`,
            `${e.detail.title ?? ""}. ${e.kind === "sla_risk" ? "Update it now, or pause it if you're waiting on a third party." : "Update the ticket and the client."}`,
            { kind: "sla", url },
          );
        if (isAdmin) say();
        else
          void supabase
            .from("ticket_assignees")
            .select("user_id")
            .eq("ticket_id", e.ticket_id)
            .eq("user_id", me)
            .maybeSingle()
            .then(({ data }) => data && say());
        return;
      }
      // The customer wrote through their private link: the team, whoever logged it, and admins.
      if (e.kind === "customer_message") {
        const d = e.detail as { from_customer?: boolean; name?: string; body?: string; number?: number };
        if (!d.from_customer || !want.ticketUpdates) return;
        const say = () => alertLive(`${d.number ? code(d.number) : "A ticket"}: ${d.name ?? "The customer"} wrote`, String(d.body ?? "").slice(0, 140), { kind: "ticket", url });
        if (isAdmin) return say();
        void Promise.all([
          supabase.from("ticket_assignees").select("user_id").eq("ticket_id", e.ticket_id).eq("user_id", me).maybeSingle(),
          supabase.from("tickets").select("created_by").eq("id", e.ticket_id).maybeSingle(),
        ]).then(([a, t]) => (a.data || t.data?.created_by === me) && say());
        return;
      }
      // Changes to a ticket you're on: status, priority, photos and voice notes.
      if (want.ticketUpdates && ["status", "priority", "attachment", "update"].includes(e.kind)) {
        void supabase
          .from("ticket_assignees")
          .select("user_id")
          .eq("ticket_id", e.ticket_id)
          .eq("user_id", me)
          .maybeSingle()
          .then(({ data }) => {
            if (!data) return;
            const what = e.kind === "update" ? "new update" : e.kind === "status" ? (e.detail.reopened ? "reopened" : `now ${STATUS[(e.detail.to ?? "") as keyof typeof STATUS] ?? e.detail.to ?? "updated"}`) : e.kind === "priority" ? "priority changed" : "new photo or voice note";
            const body = e.kind === "update" ? String(e.detail.body ?? "").slice(0, 140) : e.detail.title ?? "";
            alertLive(`${e.detail.number ? code(e.detail.number) : "Your ticket"}: ${what}`, body, { kind: "ticket", url });
          });
      }
    });
    // Chat: by your settings, unless that conversation is open on screen.
    channel = channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `org_id=eq.${orgId}` }, (p) => {
      const m = p.new as { channel_id: string; author: string | null; body: string; files: unknown[]; kind: string };
      if (!m.author || m.author === me || isOpenChat(m.channel_id)) return;
      const want = prefs();
      if (!want.chatDm && !want.chatMention && !want.chatAll) return;
      void (async () => {
        const [info, people] = await Promise.all([channelInfo(m.channel_id), chatPeople(orgId)]);
        const mentioned = /@here\b/i.test(m.body) || mentionedIds(m.body, nameIndex(people)).includes(me);
        const ok = info.dm ? want.chatDm : (mentioned && want.chatMention) || want.chatAll;
        if (!ok) return;
        const who = people.find((x) => x.id === m.author)?.name ?? "Someone";
        const what = m.body ? m.body.replace(/@SNG-(\d+)/g, "SNG-$1") : Array.isArray(m.files) && m.files.length ? "📎 Sent an attachment" : "";
        alertLive(info.dm ? who : `${who.split(" ")[0]} in #${info.name}`, what, { kind: "chat", url: `/chat/${m.channel_id}` });
      })();
    });
    if (isAdmin) {
      channel = channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "support_requests", filter: `org_id=eq.${orgId}` }, (p) => {
        if (!prefs().support) return;
        const r = p.new as { requester_name?: string; reason?: string };
        alertLive("Support is asking to look inside", `${r.requester_name ?? "Snaglist support"}: “${r.reason ?? ""}”. Tap to answer.`, { kind: "support", url: "/support" });
      });
    }
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [orgId, me, isAdmin]);
}

/** Settings → Open on: once per launch, go to the chosen tab when the preferences have loaded. */
let startedOn = false;
function useStartTab() {
  const { viewer } = useAuth();
  const prefs = useUserPrefs(viewer?.id);
  const loaded = useUserPrefsLoaded();
  useEffect(() => {
    if (startedOn || !loaded) return;
    startedOn = true;
    if (openedFromNotice()) return;
    if (prefs.startTab === "tickets") router.replace("/tickets");
    else if (prefs.startTab === "chat") router.replace("/chat");
  }, [loaded, prefs.startTab]);
}

export default function TabsLayout() {
  useLiveAlerts();
  useStartTab();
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
