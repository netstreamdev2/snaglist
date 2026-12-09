import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown, LinearTransition, ZoomIn } from "react-native-reanimated";
import { Logo } from "@/brand/logo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stat } from "@/components/support-card";
import { SlaTicket, TicketRow, useNow } from "@/components/tickets";
import { TripCard } from "@/components/trip-card";
import { drivesForWork, loadMyTrips, useTripsLive, type Trip } from "@/lib/trips";
import { Band, Card, Icon, T } from "@/components/ui";
import { lastSeen } from "@/lib/alerts-seen";
import { loadDirectory, loadHomeAlerts, loadSupport, loadTickets, type HomeAlert, type Person, type Request } from "@/lib/data";
import { AiMark } from "@/components/ai-mark";
import { glass, useTabBarSpace } from "@/components/glass";
import { SNAG_AI } from "@/lib/ai-types";
import { FollowUpsCard } from "@/components/crm";
import { KITS, kitFor } from "@/lib/kits";
import { useChatUnread } from "@/lib/chat-unread";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { isOn, isOpen, sla, type Ticket } from "@/lib/tickets";
import { useModules } from "@/lib/workspace-modules";

export default function Today() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const chatUnread = useChatUnread(orgId);
  const me = viewer?.id;
  const isAdmin = viewer?.role === "admin";
  // Every 15 s, not every second (2026-12-09): nothing here shows seconds, and each tick redrew the whole screen under the frosted tab bar.
  const now = useNow(15000);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [alerts, setAlerts] = useState<HomeAlert[]>([]);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [request, setRequest] = useState<Request | null>(null);
  const [seen, setSeen] = useState(0);
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const modules = useModules(viewer?.workspace?.id);
  const drives = drivesForWork(viewer) && modules.field;
  useFocusEffect(
    useCallback(() => {
      if (me) setSeen(lastSeen(me));
      let live = true;
      if (me && drives) loadMyTrips(me).then((t) => live && setTrips(t));
      return () => {
        live = false;
      };
    }, [me, drives]),
  );
  useTripsLive(drives ? me : undefined, () => void (me && loadMyTrips(me).then(setTrips)));
  const [refreshing, setRefreshing] = useState(false);
  const bottom = useTabBarSpace();

  const fetchAll = useCallback(async () => {
    if (!orgId || !me) return null;
    const [t, a, p, s] = await Promise.all([loadTickets(orgId), loadHomeAlerts(orgId, me, isAdmin), loadDirectory(orgId), isAdmin ? loadSupport(orgId) : Promise.resolve(null)]);
    return { t, a, p, r: s?.request ?? null };
  }, [orgId, me, isAdmin]);
  const load = useCallback(async () => {
    const r = await fetchAll();
    if (!r) return;
    setTickets(r.t);
    setAlerts(r.a);
    setPeople(r.p);
    setRequest(r.r);
  }, [fetchAll]);

  // First load, then live: any ticket change or support request reloads (batched).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    const reload = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        fetchAll().then((r) => {
          if (!live || !r) return;
          setTickets(r.t);
          setAlerts(r.a);
          setPeople(r.p);
          setRequest(r.r);
        });
      }, 250);
    };
    reload();
    let ch = supabase
      .channel(topic(`today:${orgId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `org_id=eq.${orgId}` }, reload)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, reload);
    if (isAdmin) ch = ch.on("postgres_changes", { event: "*", schema: "public", table: "support_requests", filter: `org_id=eq.${orgId}` }, reload);
    ch.subscribe();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [orgId, isAdmin, fetchAll]);

  if (!viewer) return <View style={{ flex: 1 }} />;

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Johannesburg" }).format(new Date(now)));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Johannesburg" }).format(new Date(now));

  if (!viewer.workspace) {
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 40, gap: 12 }}>
        <T v="display">Hi {viewer.firstName}.</T>
        <T>{viewer.isPlatformAdmin ? "You run the Snaglist platform. Organisations and support sessions are on the web dashboard." : "You're not in a workspace yet. Ask your company's Snaglist admin to invite you."}</T>
      </View>
    );
  }

  const open = tickets.filter(isOpen);
  const mine = open.filter((t) => isOn(t, me)).sort((a, b) => sla(a, now).msLeft - sla(b, now).msLeft);
  const atRisk = open.filter((t) => ["risk", "breached"].includes(sla(t, now).state)).length;
  const unassigned = open.filter((t) => t.assignees.length === 0).length;
  const unread = alerts.filter((a) => new Date(a.at).getTime() > seen).length + (isAdmin && request ? 1 : 0);
  // Critical: Immediate or Urgent, or any ticket at risk or breached. Admins see the whole desk; everyone else their own.
  const critical = (isAdmin ? open : mine)
    .filter((t) => t.priority === "immediate" || t.priority === "urgent" || ["risk", "breached"].includes(sla(t, now).state))
    .sort((a, b) => sla(a, now).msLeft - sla(b, now).msLeft)
    .slice(0, 2);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "transparent" }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: bottom, gap: 16 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          colors={[color.forest700]}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      {/* Top bar, Instagram-style: the logo, Snag AI, Chat (out of the tab bar since 2026-12-08) and the bell */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Logo width={118} color={color.forest700} />
        <View style={{ flex: 1 }} />
        {/* Snag AI: its mark on round glass (no tile behind it, like the console), one tap away */}
        <Pressable onPress={() => router.push("/ai")} accessibilityRole="button" accessibilityLabel="Ask Snag AI" hitSlop={8} style={({ pressed }) => [glass, { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", marginRight: 10 }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <AiMark size={26} color={SNAG_AI.bg} node={SNAG_AI.bg} />
        </Pressable>
        <Pressable onPress={() => router.navigate("/chat")} accessibilityRole="button" accessibilityLabel={chatUnread ? `Chat, ${chatUnread} unread` : "Chat"} hitSlop={8} style={({ pressed }) => [glass, { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", marginRight: 10 }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <Icon name="Chat" size={22} color={color.ink} />
          {chatUnread > 0 && (
            <Animated.View key={chatUnread} entering={ZoomIn.duration(220)} style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.forest700, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#f7f2e9" }}>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 10, color: color.paper }}>{chatUnread > 9 ? "9+" : chatUnread}</Text>
            </Animated.View>
          )}
        </Pressable>
        <Pressable onPress={() => router.push("/alerts")} accessibilityRole="button" accessibilityLabel={unread ? `Alerts, ${unread} new` : "Alerts"} hitSlop={8} style={({ pressed }) => [glass, { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <Icon name="Bell" size={22} color={color.ink} />
          {unread > 0 && (
            <Animated.View key={unread} entering={ZoomIn.duration(220)} style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.breach, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#f7f2e9" }}>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 10, color: color.paper }}>{unread > 9 ? "9+" : unread}</Text>
            </Animated.View>
          )}
        </Pressable>
      </View>

      <Animated.View entering={FadeInDown.duration(420)}>
        <T v="label">{today}</T>
        <Text style={{ fontFamily: font.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: color.ink, marginTop: 4 }}>
          {greeting}, <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>{viewer.firstName}.</Text>
        </Text>
      </Animated.View>

      {/* Trips, for the people who drive to sites */}
      {drives && trips && (
        <View style={{ gap: 8 }}>
          <T v="label">Trips</T>
          <TripCard trips={trips} onOpenAll={() => router.push("/trips")} />
        </View>
      )}

      {/* Client follow-ups you own (CRM) */}
      {orgId && me && <FollowUpsCard orgId={orgId} me={me} now={now} />}

      {/* Critical SLAs, as countdown tickets */}
      {critical.length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="label">{isAdmin ? "Critical on the desk" : "Your critical tickets"}</T>
          {critical.map((t, i) => (
            <Animated.View key={t.id} entering={FadeInDown.delay(100 + i * 80).duration(380)}>
              <SlaTicket ticket={t} now={now} onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: t.id } })} />
            </Animated.View>
          ))}
        </View>
      )}

      {/* Your tickets */}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T v="label" style={{ flex: 1 }}>
            Your tickets · {mine.length}
          </T>
          <Pressable onPress={() => router.navigate("/tickets")} hitSlop={8}>
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700 }}>All tickets</Text>
          </Pressable>
        </View>
        {mine.length ? (
          mine.slice(0, 6).map((t, i) => (
            <Animated.View key={t.id} entering={FadeInDown.delay(200 + i * 60).duration(380)} layout={LinearTransition}>
              <TicketRow ticket={t} now={now} people={people} onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: t.id } })} />
            </Animated.View>
          ))
        ) : (
          <Card style={{ padding: 14, gap: 4 }}>
            <T v="strong">Nothing on you right now</T>
            <T v="small">Tap the ticket in the middle of the bar to log one.</T>
          </Card>
        )}
      </View>

      {isAdmin && (
        <View style={{ gap: 6 }}>
          <T v="label">The desk right now</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Stat label="Open" value={open.length} swatch={color.forest700} index={0} />
            <Stat label="At risk" value={atRisk} swatch={color.risk} index={1} />
            <Stat label="Unassigned" value={unassigned} swatch={color.sand500} index={2} />
          </View>
        </View>
      )}

      <Animated.View entering={FadeInDown.delay(300).duration(420)}>
        <Band left={{ kit: KITS[0]!, title: viewer.workspace.name, sub: `${viewer.workspace.plan} plan` }} right={{ kit: kitFor(viewer.id), title: viewer.firstName, sub: [viewer.title, isAdmin ? "Admin" : "User"].filter(Boolean).join(" · ") }} height={58} />
      </Animated.View>
    </ScrollView>
  );
}
