import { router, usePathname } from "expo-router";
import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, T } from "@/components/ui";
import { color, font } from "@/lib/theme";
import { glassBackdrop, frostedPaper } from "@/components/glass";

/*
 * The app's 404: "off the map", like the console's. 404 rolls up on
 * odometer drums, a square pin drops where the screen should be, and a
 * search frame keeps widening from it, finding nothing. With reduced
 * motion everything shows its last frame and the search stands still.
 */

const DIGIT_H = 92;

/** One drum: rolls up from 0 to its digit. */
function Drum({ digit, delay }: { digit: number; delay: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(reduced ? -digit * DIGIT_H : 0);
  useEffect(() => {
    if (reduced) return;
    y.set(withDelay(delay, withTiming(-digit * DIGIT_H, { duration: 1300, easing: Easing.out(Easing.cubic) })));
  }, [y, digit, delay, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <View style={{ height: DIGIT_H, width: 74, overflow: "hidden" }}>
      <Animated.View style={style}>
        {Array.from({ length: 10 }, (_, d) => (
          <Text key={d} style={{ height: DIGIT_H, lineHeight: DIGIT_H, textAlign: "center", fontFamily: font.monoMedium, fontSize: 84, color: color.forest800 }}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/** A square search frame widening from the pin, over and over. */
function Scan({ delay }: { delay: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(reduced ? 0.5 : 0);
  useEffect(() => {
    if (reduced) return;
    t.set(withDelay(delay, withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.cubic) }), -1)));
  }, [t, delay, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: reduced ? 0.35 : 0.7 * (1 - t.get()), transform: [{ scale: 0.4 + t.get() * 1.5 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", width: 150, height: 150, borderWidth: 2, borderColor: color.forest600, borderRadius: 16 }, style]} />;
}

function Pin() {
  const reduced = useReducedMotion();
  const y = useSharedValue(reduced ? 0 : -60);
  const o = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    y.set(withDelay(700, withTiming(0, { duration: 600, easing: Easing.out(Easing.cubic) })));
    o.set(withDelay(700, withTiming(1, { duration: 300 })));
  }, [y, o, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: o.get(), transform: [{ translateY: y.get() }] }));
  return (
    <Animated.View style={[{ position: "absolute", alignItems: "center", bottom: "50%" }, style]}>
      <View style={{ width: 48, height: 48, backgroundColor: color.forest800, alignItems: "center", justifyContent: "center", borderRadius: 15 }}>
        <Text style={{ fontFamily: font.monoMedium, fontSize: 18, color: color.sand200 }}>?</Text>
      </View>
      <View style={{ width: 3, height: 18, backgroundColor: color.forest800, borderRadius: 1.5 }} />
    </Animated.View>
  );
}

export default function NotFound() {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16, paddingHorizontal: 20 }}>
      {/* A faint map grid */}
      <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.5 }}>
        {Array.from({ length: 18 }, (_, i) => (
          <View key={`h${i}`} style={{ position: "absolute", left: 0, right: 0, top: i * 52, height: 1, backgroundColor: color.sand300 }} />
        ))}
        {Array.from({ length: 9 }, (_, i) => (
          <View key={`v${i}`} style={{ position: "absolute", top: 0, bottom: 0, left: i * 52, width: 1, backgroundColor: color.sand300 }} />
        ))}
      </View>

      <Animated.View entering={FadeInDown.duration(400)}>
        <T v="label">Error 404 · screen not found</T>
      </Animated.View>
      <View style={{ flexDirection: "row", marginTop: 8 }} accessible accessibilityLabel="404">
        <Drum digit={4} delay={150} />
        <Drum digit={0} delay={260} />
        <Drum digit={4} delay={370} />
      </View>

      <View style={{ height: 230, marginTop: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.75)", overflow: "hidden", borderRadius: 16 }}>
        <Scan delay={1300} />
        <Scan delay={2100} />
        <Scan delay={2900} />
        <View style={{ width: 9, height: 9, backgroundColor: "rgba(16,36,31,0.3)", borderRadius: 3 }} />
        <Pin />
        <View style={{ position: "absolute", left: 12, right: 12, bottom: 10, flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3 }}>-26.0000, 28.0000</Text>
          <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.breach }}>nothing here</Text>
        </View>
      </View>

      <Animated.View entering={FadeInDown.delay(250).duration(420)} style={{ marginTop: 20, gap: 8 }}>
        <Text style={{ fontFamily: font.display, fontSize: 32, lineHeight: 37, color: color.ink }}>
          This screen is <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>off the map.</Text>
        </Text>
        <T>The link may be old, or the screen has moved. Nothing is broken on your phone.</T>
        {path ? (
          <View style={{ alignSelf: "flex-start", flexDirection: "row", borderWidth: 1, ...frostedPaper, paddingHorizontal: 10, paddingVertical: 6, marginTop: 4, borderRadius: 12 }}>
            <Text numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 11.5, color: color.ink2, maxWidth: 230 }}>
              {path}
            </Text>
            <Text style={{ fontFamily: font.mono, fontSize: 11.5, color: color.breach }}> · no such screen</Text>
          </View>
        ) : null}
      </Animated.View>

      <View style={{ flex: 1 }} />
      <Animated.View entering={FadeInDown.delay(400).duration(420)} style={{ gap: 8 }}>
        <Button label="Back to Today" icon="ArrowRight" onPress={() => router.replace("/")} />
        <Button label="My tickets" tone="ghost" onPress={() => router.replace("/tickets")} />
      </Animated.View>
    </View>
  );
}
