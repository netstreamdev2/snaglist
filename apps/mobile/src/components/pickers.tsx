import * as Haptics from "@/lib/haptics";
import { useEffect, useState } from "react";
import { Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  interpolateColor,
  FadeInDown,
  FadeOutUp,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { KITS, kitFor, type Kit } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import { duration, PRIORITIES, PRIORITY, STATUS, type Priority, type Status } from "@/lib/tickets";
import { Icon, type IconName } from "./ui";

const clockTime = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/* ── Priority: a thermometer ────────────────────────────────── */

const RISING: Priority[] = [...PRIORITIES].reverse(); // low → immediate, cool → hot
const TONES = RISING.map((p) => PRIORITY[p].tone);
const BULB = 40;

/** The bulb glows for Immediate (still with reduced motion). */
function Glow({ tone, on }: { tone: string; on: boolean }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(0);
  useEffect(() => {
    if (!on || reduced) {
      o.set(0);
      return;
    }
    o.set(withRepeat(withSequence(withTiming(0.55, { duration: 620 }), withTiming(0, { duration: 620 })), -1));
  }, [o, on, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", left: -5, top: -5, right: -5, bottom: -5, borderWidth: 3, borderColor: tone, borderRadius: 16 }, style]} />;
}

/**
 * Priority as a thermometer: a square bulb and a tube with a stop for each
 * priority, cool (Low) to hot (Immediate). Tap or drag along the tube; the
 * mercury slides to your pick and warms from blue to red, with a haptic
 * tick per step. The readout below shows the SLA and when it's due.
 */
export function PriorityMeter({ value, onChange, minutes, start }: { value: Priority; onChange: (p: Priority) => void; minutes: (p: Priority) => number; start?: number }) {
  const [width, setWidth] = useState(0);
  const [from] = useState(() => start ?? Date.now());
  const picked = RISING.indexOf(value);
  const level = useSharedValue(picked);
  const reduced = useReducedMotion();

  useEffect(() => {
    level.set(reduced ? picked : withTiming(picked, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [picked, level, reduced]);

  const pick = (i: number) => {
    const p = RISING[Math.max(0, Math.min(RISING.length - 1, i))]!;
    if (p === value) return;
    void Haptics.selectionAsync();
    onChange(p);
  };
  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      if (width > 0) runOnJS(pick)(Math.floor((e.x / width) * RISING.length));
    })
    .onUpdate((e) => {
      if (width > 0) runOnJS(pick)(Math.floor((e.x / width) * RISING.length));
    });

  // The mercury reaches the middle of the chosen stop, and warms as it rises.
  const mercury = useAnimatedStyle(() => ({
    width: width ? ((level.get() + 0.5) / RISING.length) * (width - 6) : 0,
    backgroundColor: interpolateColor(level.get(), [0, 1, 2, 3, 4], TONES),
  }));
  const bulb = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(level.get(), [0, 1, 2, 3, 4], TONES) }));

  const tone = PRIORITY[value].tone;
  const due = new Date(from + minutes(value) * 60000);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 0, paddingTop: 6, paddingLeft: 5 }}>
        {/* The bulb */}
        <View style={{ width: BULB, height: BULB, borderWidth: 2, borderColor: color.sand400, backgroundColor: color.paper, padding: 3, borderRadius: 7 }}>
          <Animated.View style={[{ flex: 1 }, bulb]} />
          <Glow tone={tone} on={value === "immediate"} />
        </View>
        {/* The tube: drag or tap along it */}
        <GestureDetector gesture={pan}>
          <View
            onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
            accessibilityRole="adjustable"
            accessibilityLabel={`Priority ${PRIORITY[value].label}`}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(e) => pick(picked + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
            style={{ flex: 1, height: 44, justifyContent: "center" }}
          >
            <View style={{ height: 20, marginLeft: -2, borderWidth: 2, borderLeftWidth: 0, borderColor: color.sand400, backgroundColor: color.sand50, padding: 2, justifyContent: "center", borderRadius: 6 }}>
              <Animated.View style={[{ height: "100%" }, mercury]} />
            </View>
            {/* A tick for each stop */}
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row" }}>
              {RISING.map((p, i) => (
                <View key={p} style={{ flex: 1, alignItems: "center" }}>
                  <View style={{ width: 2, height: 9, backgroundColor: i <= picked ? PRIORITY[p].tone : color.sand400, borderRadius: 1 }} />
                </View>
              ))}
            </View>
          </View>
        </GestureDetector>
      </View>
      <View style={{ flexDirection: "row", paddingLeft: BULB + 5 }}>
        {RISING.map((p) => (
          <Pressable key={p} onPress={() => pick(RISING.indexOf(p))} hitSlop={6} style={{ flex: 1 }} accessibilityRole="radio" accessibilityState={{ selected: p === value }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ textAlign: "center", fontFamily: p === value ? font.monoMedium : font.mono, fontSize: 9, letterSpacing: 0.5, textTransform: "uppercase", color: p === value ? PRIORITY[p].tone : color.ink3 }}>
              {PRIORITY[p].label}
            </Text>
          </Pressable>
        ))}
      </View>
      {/* The readout: label, SLA and the due time, replaced with a slide on every change */}
      <View style={{ backgroundColor: color.forest950, borderRadius: 14, overflow: "hidden" }}>
        <View style={{ height: 3, backgroundColor: tone, borderRadius: 1.5 }} />
        <Animated.View key={value} entering={FadeInDown.duration(220)} exiting={FadeOutUp.duration(140)} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, gap: 12 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ fontFamily: font.displayItalic, fontSize: 26, color: color.paper }}>
                {PRIORITY[value].label}
              </Text>
            </View>
            <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.onDark2 }}>
              due {clockTime.format(due)}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontFamily: font.mono, fontSize: 9, letterSpacing: 1, color: color.onDark3 }}>SLA</Text>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 24, color: color.paper }}>
              {duration(minutes(value))}
            </Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

/* ── Category: icon tiles ───────────────────────────────────── */

const CATEGORY_LOOK: Record<string, { icon: IconName; kit: Kit }> = {
  "Change Management": { icon: "Sliders", kit: KITS[6]! },
  "Follow up": { icon: "Timer", kit: KITS[8]! },
  Incident: { icon: "Alert", kit: KITS[5]! },
  Installation: { icon: "HardHat", kit: KITS[2]! },
  "Preventative Maintenance": { icon: "Shield", kit: KITS[7]! },
  Problem: { icon: "Search", kit: KITS[1]! },
};
const lookFor = (name: string) => CATEGORY_LOOK[name] ?? { icon: "Ticket" as IconName, kit: kitFor(`category:${name}`) };

/** Categories as tiles, each with its own icon and colour; the chosen one fills and its icon pops. */
export function CategoryGrid({ categories, value, onChange, disabled }: { categories: string[]; value: string | null; onChange: (c: string) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {categories.map((c, i) => {
        const on = value === c;
        const { icon, kit } = lookFor(c);
        return (
          <Animated.View key={c} entering={FadeInDown.delay(i * 35).duration(260)} style={{ width: "49%", flexGrow: 1 }}>
            <Pressable
              disabled={disabled}
              onPress={() => {
                void Haptics.selectionAsync();
                onChange(c);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 52, borderWidth: 1, borderColor: on ? kit.bg : color.sand300, backgroundColor: on ? kit.bg : color.paper, borderRadius: 16, overflow: "hidden" }, pressed && !on && { backgroundColor: color.sand100 }, disabled && !on && { opacity: 0.5 }]}
            >
              <View style={{ width: 44, alignSelf: "stretch", alignItems: "center", justifyContent: "center", backgroundColor: on ? kit.away : kit.bg }}>
                <Animated.View key={String(on)} entering={on ? ZoomIn.duration(240) : undefined}>
                  <Icon name={icon} size={19} color={kit.fg} />
                </Animated.View>
              </View>
              <Text style={{ flex: 1, paddingHorizontal: 10, fontFamily: font.uiSemibold, fontSize: 13, lineHeight: 16, color: on ? kit.fg : color.ink }}>
                {c}
              </Text>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

/* ── Status: a track ────────────────────────────────────────── */

const SHORT: Record<Status, string> = { new: "New", in_progress: "Working", en_route: "En route", on_site: "On site", waiting_client: "Client", third_party: "3rd party", done: "Closed" };

function Node({ state, onPress, disabled, label }: { state: "done" | "now" | "next"; onPress: () => void; disabled: boolean; label: string }) {
  const reduced = useReducedMotion();
  const ring = useSharedValue(0);
  useEffect(() => {
    if (state !== "now" || reduced) return;
    ring.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1));
  }, [state, reduced, ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - ring.get()), transform: [{ scale: 1 + ring.get() * 0.9 }] }));
  const size = state === "now" ? 22 : 16;
  return (
    <Pressable onPress={onPress} disabled={disabled || state === "now"} hitSlop={12} accessibilityRole="button" accessibilityLabel={label} style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
      {state === "now" && <Animated.View style={[{ position: "absolute", width: 22, height: 22, borderWidth: 2, borderColor: color.forest700, borderRadius: 7 }, ringStyle]} />}
      <View style={{ width: size, height: size, backgroundColor: state === "next" ? color.paper : color.forest700, borderWidth: 2, borderColor: state === "next" ? color.sand400 : color.forest700, borderRadius: 16 }} />
    </Pressable>
  );
}

/** The status as a track: steps done fill in, the current one pulses; tap a step to move there. */
export function StatusTrack({ flow, value, onChange, disabled }: { flow: Status[]; value: Status; onChange: (s: Status) => void; disabled?: boolean }) {
  const [w, setW] = useState(0);
  const at = Math.max(0, flow.indexOf(value));
  const step = flow.length ? w / flow.length : 0;
  const span = Math.max(0, w - step);
  const progress = useAnimatedStyle(() => ({ width: withTiming(flow.length > 1 ? (span * at) / (flow.length - 1) : 0, { duration: 320, easing: Easing.out(Easing.cubic) }) }));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ paddingVertical: 6 }}>
      {w > 0 && (
        <>
          <View style={{ position: "absolute", left: step / 2, width: span, top: 18, height: 2, backgroundColor: color.sand300, borderRadius: 1 }} />
          <Animated.View style={[{ position: "absolute", left: step / 2, top: 18, height: 2, backgroundColor: color.forest700, borderRadius: 1 }, progress]} />
        </>
      )}
      <View style={{ flexDirection: "row" }}>
        {flow.map((s, i) => (
          <View key={s} style={{ flex: 1, alignItems: "center" }}>
            <Node state={i < at ? "done" : i === at ? "now" : "next"} onPress={() => onChange(s)} disabled={Boolean(disabled)} label={`Move to ${STATUS[s]}`} />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ marginTop: 4, paddingHorizontal: 2, fontFamily: i === at ? font.monoMedium : font.mono, fontSize: 9, letterSpacing: 0.3, textTransform: "uppercase", color: i === at ? color.forest800 : i < at ? color.ink2 : color.ink3 }}>
              {SHORT[s]}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
