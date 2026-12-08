import { goBack } from "@/lib/nav";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertRow } from "@/components/alert-row";
import { useNow } from "@/components/tickets";
import { Card, Icon, ScreenHeader, T } from "@/components/ui";
import { loadHomeAlerts, loadSupport, type HomeAlert, type Request } from "@/lib/data";
import { lastSeen, markSeen } from "@/lib/alerts-seen";
import { KITS } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glassBackdrop } from "@/components/glass";

/** Alerts: what changed on tickets that concern you (admins: the whole desk, and support asking for access). */
export default function Alerts() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id;
  const isAdmin = viewer?.role === "admin";
  const now = useNow(30000);
  const [alerts, setAlerts] = useState<HomeAlert[] | null>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // What counted as unread when you opened this page; opening it marks everything seen.
  const [seenAt] = useState(() => (me ? lastSeen(me) : 0));
  useEffect(() => {
    if (me) markSeen(me);
  }, [me]);

  const fetchAll = useCallback(async () => {
    if (!orgId || !me) return null;
    const [a, s] = await Promise.all([loadHomeAlerts(orgId, me, isAdmin), isAdmin ? loadSupport(orgId) : Promise.resolve(null)]);
    return { a, r: s?.request ?? null };
  }, [orgId, me, isAdmin]);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    const reload = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        fetchAll().then((r) => {
          if (!live || !r) return;
          setAlerts(r.a);
          setRequest(r.r);
          if (me) markSeen(me);
        });
      }, 200);
    };
    reload();
    let ch = supabase.channel(topic(`alerts-page:${orgId}`)).on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `org_id=eq.${orgId}` }, reload);
    if (isAdmin) ch = ch.on("postgres_changes", { event: "*", schema: "public", table: "support_requests", filter: `org_id=eq.${orgId}` }, reload);
    ch.subscribe();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [orgId, me, isAdmin, fetchAll]);

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={isAdmin ? "Your desk" : "Your tickets"} title="Alerts" onBack={() => goBack()} />
      <FlatList
        data={alerts ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: 16, gap: 6, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[color.forest700]}
            onRefresh={async () => {
              setRefreshing(true);
              const r = await fetchAll();
              if (r) {
                setAlerts(r.a);
                setRequest(r.r);
              }
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          isAdmin && request ? (
            <Animated.View entering={FadeInDown.duration(320)} style={{ marginBottom: 6 }}>
              <Pressable onPress={() => router.push("/support")} style={{ flexDirection: "row", backgroundColor: color.amberBg, borderWidth: 1, borderColor: color.amberEdge, borderRadius: 16, overflow: "hidden" }}>
                <View style={{ width: 44, backgroundColor: KITS[2]!.bg, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="Shield" size={18} color={color.paper} />
                </View>
                <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 10 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.amberInk }}>
                    Snaglist support is asking to look inside
                  </Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.amberInk, opacity: 0.85 }}>
                    {request.requesterName}: “{request.reason}” · tap to answer
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          ) : undefined
        }
        ListEmptyComponent={
          alerts ? (
            <Card style={{ padding: 16, gap: 4 }}>
              <T v="strong">All quiet</T>
              <T v="small">When someone gives you a ticket or moves one of yours, it shows up here{isAdmin ? ", along with every ticket logged on the desk" : ""}.</T>
            </Card>
          ) : undefined
        }
        renderItem={({ item, index }) => <AlertRow a={item} now={now} index={index} unread={new Date(item.at).getTime() > seenAt} />}
      />
    </View>
  );
}
