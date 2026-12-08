import { goBack } from "@/lib/nav";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import Animated, { Easing, LinearTransition, SlideInLeft, SlideInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Band, Icon, ScreenHeader, T } from "@/components/ui";
import { loadPeople, type Person } from "@/lib/data";
import { KITS, kitFor, type Kit } from "@/lib/kits";
import { useAuth, ROLE_LABEL } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { glassBackdrop, frostedPaper } from "@/components/glass";

type Filter = "all" | "leads";
const isLead = (p: Person) => p.role === "admin" || p.management;

/** A title's colour says which desk it belongs to, in the desks' own hues; anything else stays sand. */
function titleKit(title: string | null): Kit {
  if (!title) return KITS[9]!;
  if (/develop|programmer|software/i.test(title)) return KITS[8]!;
  if (/technician|field/i.test(title)) return KITS[2]!;
  if (/support|service desk/i.test(title)) return KITS[4]!;
  if (/operations|manager|director/i.test(title)) return KITS[6]!;
  return KITS[9]!;
}

/**
 * Everyone in the workspace, as kit bands: the person in their own kit on
 * the left, their job title in its desk's kit on the right.
 */
export default function People() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const [people, setPeople] = useState<Person[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (orgId) setPeople((await loadPeople(orgId)).people);
  }, [orgId]);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    loadPeople(orgId).then((r) => live && setPeople(r.people));
    return () => {
      live = false;
    };
  }, [orgId]);

  const q = query.trim().toLowerCase();
  const shown = people.filter((p) => (filter === "all" || isLead(p)) && (!q || p.name.toLowerCase().includes(q) || (p.title ?? "").toLowerCase().includes(q)));
  const tabs: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "Everyone", n: people.length },
    { key: "leads", label: "Management & Admins", n: people.filter(isLead).length },
  ];

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={viewer?.workspace?.name} title="People" onBack={() => goBack()} />
      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: color.sand300 }}>
          {tabs.map((t) => {
            const on = filter === t.key;
            return (
              <Pressable key={t.key} onPress={() => setFilter(t.key)} style={{ paddingVertical: 10, marginRight: 18 }}>
                <Text style={{ fontFamily: on ? font.uiSemibold : font.uiMedium, fontSize: 14, color: on ? color.ink : color.ink3 }}>
                  {t.label} <Text style={{ fontFamily: font.mono, fontSize: 11, color: on ? color.forest700 : color.ink3 }}>{t.n}</Text>
                </Text>
                {on && <Animated.View layout={LinearTransition} style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 2, backgroundColor: color.forest700, borderRadius: 1 }} />}
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", height: 44, borderWidth: 1, ...frostedPaper, borderRadius: 12, overflow: "hidden" }}>
          <View style={{ width: 40, alignItems: "center" }}>
            <Icon name="Search" size={17} color={color.ink3} />
          </View>
          <TextInput value={query} onChangeText={setQuery} placeholder="Name or title" placeholderTextColor="#9aa39f" style={{ flex: 1, fontFamily: font.ui, fontSize: 15, color: color.ink }} />
        </View>
      </View>

      <FlatList
        data={shown}
        keyExtractor={(p) => p.id}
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
        ListEmptyComponent={<T v="small" style={{ textAlign: "center", marginTop: 24 }}>{people.length ? `Nobody matches “${query}”.` : "Loading…"}</T>}
        renderItem={({ item: p, index }) => (
          // Bands slide in from alternate sides, like a fixture list, and ease to a stop (no bounce).
          <Animated.View entering={(index % 2 ? SlideInRight : SlideInLeft).delay(Math.min(index, 10) * 70).duration(460).easing(Easing.out(Easing.cubic))} layout={LinearTransition.duration(240)}>
            <Band
              left={{ kit: kitFor(p.id), title: p.name, sub: `${ROLE_LABEL[p.role]}${p.id === viewer?.id ? " · you" : ""} · since ${p.joined}` }}
              right={{ kit: titleKit(p.title), title: p.title ?? "No title", sub: p.management ? "Management" : p.role === "admin" ? "Runs Snaglist here" : "Team" }}
            />
          </Animated.View>
        )}
      />
    </View>
  );
}
