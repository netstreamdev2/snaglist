import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNow } from "@/components/tickets";
import { Icon, T } from "@/components/ui";
import { loadChannels, loadDirectory, type Channel, type Person } from "@/lib/data";
import { kitFor } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";

const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
};

/** The workspace's channels, each in its own kit, with the latest message. */
export default function Chat() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const now = useNow(30000);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    const [c, p] = await Promise.all([loadChannels(orgId), loadDirectory(orgId)]);
    setChannels(c);
    setPeople(p);
  }, [orgId]);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    const reload = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        Promise.all([loadChannels(orgId), loadDirectory(orgId)]).then(([c, p]) => {
          if (!live) return;
          setChannels(c);
          setPeople(p);
        });
      }, 250);
    };
    reload();
    const ch = supabase.channel(`chat-list:${orgId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `org_id=eq.${orgId}` }, reload).subscribe();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [orgId]);

  return (
    <View style={{ flex: 1, backgroundColor: color.sand200, paddingTop: insets.top + 16 }}>
      <View style={{ paddingHorizontal: 16 }}>
        <Text style={{ fontFamily: font.display, fontSize: 32, letterSpacing: -0.6, color: color.ink }}>
          Ch<Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>at.</Text>
        </Text>
        <T v="small">Everyone in {viewer?.workspace?.name ?? "your workspace"}.</T>
      </View>
      <FlatList
        data={channels ?? []}
        keyExtractor={(c) => c.id}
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
        ListEmptyComponent={<T v="small" style={{ textAlign: "center", marginTop: 24 }}>{channels === null ? "Loading…" : "No channels yet."}</T>}
        renderItem={({ item: c, index }) => {
          const kit = kitFor(`channel:${c.name}`);
          const author = c.last?.author ? people.get(c.last.author)?.name.split(" ")[0] : undefined;
          return (
            <Animated.View entering={FadeInDown.delay(index * 55).duration(340)}>
              <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: c.id, name: c.name } })} style={({ pressed }) => [{ flexDirection: "row", minHeight: 64, backgroundColor: color.paper, borderWidth: 1, borderColor: color.sand300 }, pressed && { backgroundColor: color.sand50 }]}>
                <View style={{ width: 56, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="Hash" size={22} color={kit.fg} />
                </View>
                <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center" }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={{ flex: 1, fontFamily: font.uiBlack, fontSize: 15, letterSpacing: 0.3, textTransform: "uppercase", color: color.ink }}>{c.name}</Text>
                    {c.last && <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3 }}>{ago(c.last.at, now)}</Text>}
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: font.ui, fontSize: 13, color: color.ink3, marginTop: 2 }}>
                    {c.last ? `${author ?? "Someone"}: ${c.last.body}` : (c.topic ?? "No messages yet")}
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          );
        }}
      />
    </View>
  );
}
