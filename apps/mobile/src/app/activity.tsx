import { goBack } from "@/lib/nav";
import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card, Icon, ScreenHeader, T, type IconName } from "@/components/ui";
import { loadAlerts, type Alert } from "@/lib/data";
import { KITS, type Kit } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glassBackdrop, frostedPaper } from "@/components/glass";

/** Each kind of event wears its own kit, so the feed reads at a glance. */
function look(action: string): { kit: Kit; icon: IconName } {
  if (action.startsWith("support.")) return { kit: KITS[2]!, icon: "Shield" };
  if (action.startsWith("invite.")) return { kit: KITS[8]!, icon: "Mail" };
  if (action.startsWith("title.")) return { kit: KITS[6]!, icon: "Badge" };
  if (action === "member.removed") return { kit: KITS[1]!, icon: "Close" };
  return { kit: KITS[0]!, icon: "People" };
}

/**
 * Alerts. For admins: the workspace's audit trail, live. Everyone else
 * gets their tickets and jobs here once those move into the database.
 */
export default function Activity() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const isAdmin = viewer?.role === "admin";
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAlerts = useCallback(() => (orgId && isAdmin ? loadAlerts(orgId) : Promise.resolve([])), [orgId, isAdmin]);
  const load = useCallback(async () => setAlerts(await fetchAlerts()), [fetchAlerts]);
  useEffect(() => {
    let live = true;
    fetchAlerts().then((a) => live && setAlerts(a));
    return () => {
      live = false;
    };
  }, [fetchAlerts]);

  // New events arrive while you're looking (Realtime sends only what you may read).
  useEffect(() => {
    if (!orgId || !isAdmin) return;
    const ch = supabase
      .channel(topic(`alerts:${orgId}`))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_events", filter: `org_id=eq.${orgId}` }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [orgId, isAdmin, load]);

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Admins only" title="Activity log" onBack={() => goBack()} />
      <T v="small" style={{ paddingHorizontal: 16 }}>
        {isAdmin ? "Every change to people, roles, titles and support access, as it happens." : "Only your workspace's admins can see the activity log."}
      </T>
      <FlatList
        data={alerts ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: 16, gap: 6, paddingBottom: 32 }}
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
        ListEmptyComponent={
          alerts ? (
            <Card style={{ padding: 16, gap: 6 }}>
              <T v="strong">Nothing yet</T>
              <T v="small">{isAdmin ? "Changes to your workspace will appear here." : "Nothing to show."}</T>
            </Card>
          ) : undefined
        }
        renderItem={({ item: a, index }) => {
          const { kit, icon } = look(a.action);
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 45).duration(360)} style={{ flexDirection: "row", ...frostedPaper, borderWidth: 1, borderRadius: 16, overflow: "hidden" }}>
              <View style={{ width: 46, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
                <Icon name={icon} size={19} color={kit.fg} />
              </View>
              <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10 }}>
                <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 19, color: color.ink2 }}>
                  <Text style={{ fontFamily: font.uiSemibold, color: color.ink }}>{a.who}</Text> {a.text}
                </Text>
                <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3, marginTop: 4 }}>{a.at}</Text>
              </View>
            </Animated.View>
          );
        }}
      />
    </View>
  );
}
