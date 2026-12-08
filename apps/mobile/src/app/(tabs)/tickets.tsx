import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TicketRow, useNow } from "@/components/tickets";
import { Icon, T } from "@/components/ui";
import { loadDirectory, loadTickets, type Person } from "@/lib/data";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glass, glassInset, useTabBarSpace } from "@/components/glass";
import { code, isOn, isOpen, sla, type Ticket } from "@/lib/tickets";

type Filter = "mine" | "open" | "unassigned" | "waiting" | "closed";

/** Every ticket in the workspace, read through row-level security, live. */
export default function Tickets() {
  const insets = useSafeAreaInsets();
  const bottom = useTabBarSpace();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id;
  const now = useNow(15000);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    const [t, p] = await Promise.all([loadTickets(orgId), loadDirectory(orgId)]);
    setTickets(t);
    setPeople(p);
  }, [orgId]);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    const reload = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        Promise.all([loadTickets(orgId), loadDirectory(orgId)]).then(([t, p]) => {
          if (!live) return;
          setTickets(t);
          setPeople(p);
        });
      }, 200);
    };
    reload();
    const ch = supabase.channel(topic(`tickets:${orgId}`)).on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `org_id=eq.${orgId}` }, reload).subscribe();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [orgId]);

  const all = tickets ?? [];
  const pass: Record<Filter, (t: Ticket) => boolean> = {
    mine: (t) => isOpen(t) && isOn(t, me),
    open: isOpen,
    unassigned: (t) => isOpen(t) && t.assignees.length === 0,
    waiting: (t) => t.status === "waiting_client" || t.status === "third_party",
    closed: (t) => !isOpen(t),
  };
  const tabs: { key: Filter; label: string }[] = [
    { key: "mine", label: "Mine" },
    { key: "open", label: "Open" },
    { key: "unassigned", label: "Unassigned" },
    { key: "waiting", label: "Waiting" },
    { key: "closed", label: "Closed" },
  ];
  const q = query.trim().toLowerCase();
  const shown = all
    .filter(pass[filter])
    .filter((t) => !q || code(t.number).toLowerCase().includes(q) || t.title.toLowerCase().includes(q) || (t.client ?? "").toLowerCase().includes(q) || (t.site ?? "").toLowerCase().includes(q))
    .sort((a, b) => (filter === "closed" ? new Date(b.closedAt ?? b.updatedAt).getTime() - new Date(a.closedAt ?? a.updatedAt).getTime() : sla(a, now).msLeft - sla(b, now).msLeft));

  return (
    <View style={{ flex: 1, backgroundColor: "transparent", paddingTop: insets.top + 16 }}>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <Text style={{ fontFamily: font.display, fontSize: 32, letterSpacing: -0.6, color: color.ink }}>
          Tick<Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>ets.</Text>
        </Text>
        <View style={[glass, { flexDirection: "row", alignItems: "center", height: 48, borderRadius: 16 }]}>
          <View style={{ width: 40, alignItems: "center" }}>
            <Icon name="Search" size={17} color={color.ink3} />
          </View>
          <TextInput value={query} onChangeText={setQuery} placeholder="SNG number, title, client or site" placeholderTextColor="#9aa39f" autoCorrect={false} style={{ flex: 1, fontFamily: font.ui, fontSize: 15, color: color.ink }} />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8} style={{ paddingHorizontal: 12 }}>
              <Icon name="Close" size={15} color={color.ink3} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {/* Status as glass chips; the chosen one is forest */}
      <View style={{ marginTop: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
          {tabs.map((t) => {
            const on = filter === t.key;
            const n = all.filter(pass[t.key]).length;
            return (
              <Pressable key={t.key} onPress={() => setFilter(t.key)} style={({ pressed }) => [on ? { backgroundColor: color.forest700, borderRadius: 14, boxShadow: "0px 8px 16px -8px rgba(26,79,67,0.8)" } : [glassInset, { borderRadius: 14 }], { height: 36, paddingHorizontal: 13, justifyContent: "center" }, pressed && { transform: [{ scale: 0.96 }] }]}>
                <Text style={{ fontFamily: on ? font.uiBold : font.uiMedium, fontSize: 13.5, color: on ? color.paper : color.ink2 }}>
                  {t.label} <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: on ? "rgba(255,253,249,0.8)" : color.ink3 }}>{n}</Text>
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: bottom }}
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
          <T v="small" style={{ textAlign: "center", marginTop: 24 }}>
            {tickets === null ? "Loading…" : q ? `Nothing matches “${query}”.` : filter === "mine" ? "Nothing on you right now." : "No tickets here."}
          </T>
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(340)} layout={LinearTransition.duration(240)}>
            <TicketRow ticket={item} now={now} people={people} onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: item.id } })} />
          </Animated.View>
        )}
      />
    </View>
  );
}
