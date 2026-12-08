import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { color, font } from "@/lib/theme";
import { km, type Trip } from "@/lib/trips";
import { Icon } from "./ui";
import { frostedPaper } from "@/components/glass";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/** This month's kilometres from a list of trips. */
export function monthKm(trips: Trip[], now = Date.now()) {
  const d = new Date(now);
  return trips.filter((t) => t.distanceKm !== null && new Date(t.startedAt).getMonth() === d.getMonth() && new Date(t.startedAt).getFullYear() === d.getFullYear()).reduce((n, t) => n + (t.distanceKm ?? 0), 0);
}

/** A dot that breathes while you're on the road (still with reduced motion). */
function Live() {
  const reduced = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    o.set(withRepeat(withSequence(withTiming(0.3, { duration: 700 }), withTiming(1, { duration: 700 })), -1));
  }, [o, reduced]);
  const s = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[{ width: 8, height: 8, backgroundColor: color.sand400, borderRadius: 2 }, s]} />;
}

/**
 * Trips at a glance, for the people who drive to sites: on the road
 * (with "I've arrived"), or ready to start one, with this month's km.
 */
export function TripCard({ trips, onOpenAll }: { trips: Trip[]; onOpenAll?: () => void }) {
  const [now] = useState(() => Date.now());
  const open = trips.find((t) => !t.endedAt);
  const month = monthKm(trips, now);

  if (open) {
    return (
      <Animated.View entering={FadeInDown.duration(320)} style={{ backgroundColor: color.forest900, borderRadius: 20, overflow: "hidden" }}>
        <View style={{ padding: 14, gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Live />
            <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.sand400, textTransform: "uppercase" }}>On the road since {time.format(new Date(open.startedAt))}</Text>
          </View>
          <Text style={{ fontFamily: font.display, fontSize: 21, color: color.paper }}>
            {open.purpose}
            {open.client ? <Text style={{ fontFamily: font.displayItalic, color: color.sand400 }}> · {open.client}</Text> : null}
          </Text>
          <Text style={{ fontFamily: font.mono, fontSize: 11.5, color: color.onDark2 }}>Set off at {km(open.startKm ?? 0)} km{open.start?.name ? ` · ${open.start.name}` : ""}</Text>
        </View>
        <Pressable onPress={() => router.push({ pathname: "/trip", params: { mode: "arrive", id: open.id } })} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, backgroundColor: color.sand400, borderRadius: 16 }, pressed && { opacity: 0.9 }]}>
          <Icon name="Pin" size={18} color={color.forest950} />
          <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.forest950 }}>I&apos;ve arrived</Text>
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeInDown.duration(320)} style={{ flexDirection: "row", borderWidth: 1, ...frostedPaper, borderRadius: 16, overflow: "hidden" }}>
      <Pressable onPress={onOpenAll} style={({ pressed }) => [{ flex: 1, padding: 12, gap: 2 }, pressed && { backgroundColor: color.sand50 }]}>
        <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.ink3, textTransform: "uppercase" }}>Kilometres this month</Text>
        <Text style={{ fontFamily: font.monoMedium, fontSize: 24, color: color.ink }}>{km(month)} km</Text>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 12.5, color: color.forest700 }}>My trips →</Text>
      </Pressable>
      <Pressable onPress={() => router.push({ pathname: "/trip", params: { mode: "start" } })} accessibilityRole="button" style={({ pressed }) => [{ width: 124, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: color.forest700 }, pressed && { opacity: 0.88 }]}>
        <Icon name="Navigate" size={22} color={color.paper} />
        <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: color.paper }}>Start a trip</Text>
      </Pressable>
    </Animated.View>
  );
}
