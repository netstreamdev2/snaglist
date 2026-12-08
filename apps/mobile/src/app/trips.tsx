import { goBack } from "@/lib/nav";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, SectionList, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { monthKm, TripCard } from "@/components/trip-card";
import { Card, Icon, ScreenHeader, T } from "@/components/ui";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { currentMonth, km, loadMyTrips, shareMonth, useTripsLive, type Trip, METHOD_LABEL } from "@/lib/trips";
import { glassBackdrop, frostedPaper } from "@/components/glass";

const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Johannesburg" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/** Your kilometres: this month at a glance, every trip by day; tap one to fix or delete it. */
export default function Trips() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const me = viewer?.id ?? "";
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [exportError, setExportError] = useState("");
  const orgId = viewer?.workspace?.id;

  const share = async (format: "xlsx" | "pdf") => {
    if (!orgId || exporting) return;
    setExporting(format);
    setExportError("");
    const err = await shareMonth(orgId, currentMonth(), format);
    setExporting(null);
    if (err) setExportError(err);
  };

  // Reload whenever you come back (after starting, arriving or editing).
  useFocusEffect(
    useCallback(() => {
      let live = true;
      if (me) loadMyTrips(me).then((t) => live && setTrips(t));
      return () => {
        live = false;
      };
    }, [me]),
  );

  useTripsLive(me || undefined, () => void loadMyTrips(me).then(setTrips));

  const all = trips ?? [];
  const [now] = useState(() => Date.now());
  const week = all.filter((t) => t.distanceKm !== null && now - new Date(t.startedAt).getTime() < 7 * 86400e3).reduce((n, t) => n + (t.distanceKm ?? 0), 0);
  const thisMonth = all.filter((t) => new Date(t.startedAt).getMonth() === new Date(now).getMonth() && t.endedAt).length;
  const done = all.filter((t) => t.endedAt);
  const sections = Object.values(
    done.reduce<Record<string, { title: string; total: number; data: Trip[] }>>((acc, t) => {
      const k = day.format(new Date(t.startedAt));
      acc[k] ??= { title: k, total: 0, data: [] };
      acc[k].data.push(t);
      acc[k].total += t.distanceKm ?? 0;
      return acc;
    }, {}),
  );

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Kilometres" title="My trips" onBack={() => goBack()} />
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 16, gap: 6, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[color.forest700]}
            onRefresh={async () => {
              setRefreshing(true);
              setTrips(await loadMyTrips(me));
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <Animated.View entering={FadeInDown.duration(320)} style={{ backgroundColor: color.forest950, padding: 16, gap: 10, borderRadius: 16 }}>
              <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.onDark3 }}>THIS MONTH</Text>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 40, color: color.paper }}>
                {km(monthKm(all, now))}
                <Text style={{ fontSize: 16, color: color.sand400 }}> km</Text>
              </Text>
              <View style={{ flexDirection: "row", gap: 18 }}>
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.onDark2 }}>{thisMonth} trips</Text>
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.onDark2 }}>{km(week)} km this week</Text>
              </View>
              <View style={{ flexDirection: "row", gap: 1, marginTop: 4, marginHorizontal: -16, marginBottom: -16, borderTopWidth: 1, borderTopColor: color.forest800 }}>
                {(["xlsx", "pdf"] as const).map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => void share(f)}
                    disabled={Boolean(exporting)}
                    accessibilityRole="button"
                    accessibilityLabel={f === "xlsx" ? "Export this month to Excel" : "Export this month as PDF"}
                    style={({ pressed }) => [{ flex: 1, height: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: f === "xlsx" ? color.forest700 : color.forest900 }, pressed && { opacity: 0.85 }]}
                  >
                    {exporting === f ? <ActivityIndicator size="small" color={color.sand400} /> : <Icon name="Send" size={17} color={color.sand400} />}
                    <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: color.paper }}>{f === "xlsx" ? "Excel" : "PDF"}</Text>
                  </Pressable>
                ))}
              </View>
            </Animated.View>
            {exportError ? <T v="small" style={{ color: color.breach }}>{exportError}</T> : null}
            <TripCard trips={all} />
            {trips !== null && done.length === 0 && (
              <Card style={{ padding: 14, gap: 4 }}>
                <T v="strong">No trips yet</T>
                <T v="small">Start one when you set off: type or scan the odometer, then do the same when you arrive. The kilometres are the difference.</T>
              </Card>
            )}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: "row", alignItems: "baseline", marginTop: 12, marginBottom: 2 }}>
            <T v="label" style={{ flex: 1 }}>
              {section.title}
            </T>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: color.ink2 }}>{km(section.total)} km</Text>
          </View>
        )}
        renderItem={({ item: t, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(280)}>
            <Pressable onPress={() => router.push({ pathname: "/trip", params: { mode: "edit", id: t.id } })} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", ...frostedPaper, borderWidth: 1, borderRadius: 16, overflow: "hidden" }, pressed && { backgroundColor: color.sand50 }]}>
              <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 3 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>
                  {t.purpose}
                  {t.client ? <Text style={{ fontFamily: font.ui, color: color.ink3 }}> · {t.client}</Text> : null}
                </Text>
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>
                  {time.format(new Date(t.startedAt))} · {t.startKm !== null ? `${km(t.startKm)} → ${t.endKm !== null ? km(t.endKm) : "…"}` : METHOD_LABEL[t.method]}{t.startKm !== null && t.method !== "odometer" ? ` · ${METHOD_LABEL[t.method]}` : ""}
                </Text>
              </View>
              <View style={{ width: 92, alignSelf: "stretch", alignItems: "center", justifyContent: "center", backgroundColor: color.sand50, borderLeftWidth: 1, borderLeftColor: color.sand300 }}>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: font.monoMedium, fontSize: 17, color: color.forest800 }}>
                  {km(t.distanceKm ?? 0)}
                </Text>
                <Text style={{ fontFamily: font.mono, fontSize: 9, letterSpacing: 0.8, color: color.ink3 }}>KM</Text>
              </View>
            </Pressable>
          </Animated.View>
        )}
      />
    </View>
  );
}
