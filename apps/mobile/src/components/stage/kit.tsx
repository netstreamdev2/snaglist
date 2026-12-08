import { useEffect, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { Icon, type IconName } from "@/components/ui";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";

/*
 * The stage's kit on the phone (2026-12-05): the console's ticket stage in
 * a pocket. A dark stage lit softly in the desk's colour, paper glass that
 * carries the words (always readable), rounded everything.
 *
 * Motion is calm on the phone (the user: the console's level of drama made
 * it "feel like a video game and not a serious app"; keep it at a 2 or 3):
 * short fades, numbers that roll once, a soft glow where a value lands.
 * No bursts, flights, flashes, bounces or loops. Reduced motion: nothing
 * moves at all.
 */

export type By = "you" | "spotted" | "ai" | null;
/** A mounted View (what refs and measureInWindow work with). */
export type ViewInstance = ComponentRef<typeof View>;
export const AI_LIME = "#c6f36b";
export const AI_VIOLET = "#4b3fd1";

/** "#1a4f43" + alpha → "rgba(26,79,67,a)". */
export function tint(hex: string, a: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Paper glass on the dark stage: the surfaces that carry words. */
export const paper: ViewStyle = {
  backgroundColor: "rgba(255,253,249,0.95)",
  backgroundImage: "linear-gradient(160deg, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 60%)",
  borderRadius: 22,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.9)",
  boxShadow: "inset 0px 1px 0px 0px #ffffff, 0px 16px 30px -20px rgba(0,0,0,0.55)",
};

/** Dark glass on the stage: small controls and the narrator. */
export const smoke: ViewStyle = {
  backgroundColor: "rgba(255,255,255,0.08)",
  borderRadius: 16,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.14)",
  boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.12)",
};

/* ── The lit world ─────────────────────────────────────────── */

const LIGHTS = [
  { x: -0.5, y: -0.2, size: 1.5, a: 0.4 },
  { x: 0.35, y: 0.3, size: 1.2, a: 0.24 },
  { x: -0.25, y: 0.75, size: 1.3, a: 0.2 },
];

/** The stage behind everything: deep forest, lit softly by the desk's colour. Still. */
export function StageWorld({ hue }: { hue: string }) {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#0a211c", backgroundImage: "linear-gradient(180deg, #0d2a23 0%, #0a211c 50%, #071813 100%)" }]}>
      {LIGHTS.map((l, i) => (
        <Animated.View
          key={`${hue}-${i}`}
          entering={FadeIn.duration(500)}
          style={{ position: "absolute", left: width * l.x, top: height * l.y, width: width * l.size, height: width * l.size, backgroundImage: `radial-gradient(circle at center, ${tint(hue, l.a)} 0%, transparent 66%)` }}
        />
      ))}
    </View>
  );
}

/* ── Words ─────────────────────────────────────────────────── */

/** A step's heading on the dark stage: a question, a line under it. */
export function StepHeading({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <View style={{ gap: 4, paddingHorizontal: 4 }}>
      <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.6, color: color.onDark3 }}>{`STEP ${n} OF 6`}</Text>
      <Text style={{ fontFamily: font.display, fontSize: 28, lineHeight: 34, color: color.paper }}>{title}</Text>
      {sub ? <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: color.onDark2 }}>{sub}</Text> : null}
    </View>
  );
}

/** A small label above a group, on paper or on the stage. */
export function GroupLabel({ children, dark, right }: { children: ReactNode; dark?: boolean; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text style={{ flex: 1, fontFamily: font.uiBold, fontSize: 11.5, letterSpacing: 1.1, textTransform: "uppercase", color: dark ? color.onDark2 : color.ink3 }}>{children}</Text>
      {right}
    </View>
  );
}

/** Who set a value: you, the words, or Snag AI. */
export function ByMark({ by, dark }: { by: By; dark?: boolean }) {
  if (!by) return null;
  const look = by === "ai" ? { dot: AI_LIME, ring: AI_VIOLET, text: "Snag AI" } : by === "spotted" ? { dot: "#7fb3a3", ring: "transparent", text: "From the words" } : { dot: color.forest700, ring: "transparent", text: "Yours" };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: look.dot, borderWidth: by === "ai" ? 1 : 0, borderColor: look.ring }} />
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 11, color: dark ? color.onDark2 : color.ink3 }}>{look.text}</Text>
    </View>
  );
}

/* ── Buttons ───────────────────────────────────────────────── */

/** The button that moves on: the desk's colour. */
export function GoButton({ hue, label, onPress, disabled, busy, icon = "ArrowRight", style }: { hue: string; label: string; onPress: () => void; disabled?: boolean; busy?: boolean; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const off = disabled || busy;
  return (
    <Pressable
      disabled={off}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        {
          flexGrow: 1,
          flexShrink: 1,
          minHeight: 54,
          borderRadius: 18,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          paddingHorizontal: 16,
          paddingVertical: 10,
          backgroundColor: off && !busy ? "rgba(255,255,255,0.12)" : hue,
          backgroundImage: off && !busy ? undefined : "linear-gradient(160deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 55%)",
          borderWidth: 1,
          borderColor: off && !busy ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.3)",
          boxShadow: off ? undefined : `0px 10px 22px -14px ${hue}, inset 0px 1px 0px 0px rgba(255,255,255,0.3)`,
          opacity: pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <Text style={{ flexShrink: 1, textAlign: "center", fontFamily: font.uiBold, fontSize: 15.5, color: off && !busy ? color.onDark3 : color.paper }}>{label}</Text>
      {busy ? <Spinner /> : <Icon name={icon} size={18} color={off ? color.onDark3 : color.paper} strokeWidth={2} />}
    </Pressable>
  );
}

/** Dark glass button (Back, Desks). */
export function SmokeButton({ label, icon, flip, onPress, style }: { label: string; icon?: IconName; flip?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button"
      style={({ pressed }) => [smoke, { minHeight: 54, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, opacity: pressed ? 0.75 : 1 }, style]}
    >
      {icon && (
        <View style={flip ? { transform: [{ rotate: "180deg" }] } : undefined}>
          <Icon name={icon} size={17} color={color.onDark} />
        </View>
      )}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.onDark }}>{label}</Text>
    </Pressable>
  );
}

/** A small turning square, for busy buttons (still under reduced motion). */
export function Spinner({ tone = color.paper, size = 16 }: { tone?: string; size?: number }) {
  const reduced = useReducedMotion();
  const r = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    r.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1));
  }, [reduced, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get() * 360}deg` }] }));
  return <Animated.View style={[{ width: size, height: size, borderRadius: size * 0.3, borderWidth: 2, borderColor: tint(tone, 0.3), borderTopColor: tone }, style]} />;
}

/** A choice on paper: a rounded tile (never a pill), the desk's colour when on. */
export function Choice({
  label,
  hint,
  on,
  by,
  hue,
  onPress,
  icon,
  style,
  compact,
}: {
  label: string;
  hint?: string;
  on: boolean;
  by?: By;
  hue: string;
  onPress: (v: ViewInstance | null) => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const ref = useRef<ViewInstance>(null);
  return (
    <Pressable
      ref={ref}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress(ref.current);
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      style={({ pressed }) => [
        {
          flexGrow: 1,
          minHeight: compact ? 40 : 58,
          borderRadius: compact ? 12 : 16,
          paddingHorizontal: compact ? 11 : 13,
          paddingVertical: compact ? 8 : 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: on ? hue : pressed ? color.sand100 : "rgba(255,255,255,0.75)",
          borderWidth: 1,
          borderColor: on ? hue : "rgba(16,36,31,0.1)",
          boxShadow: on ? undefined : "inset 0px 1px 0px 0px #ffffff",
        },
        style,
      ]}
    >
      {icon && <Icon name={icon} size={compact ? 15 : 18} color={on ? color.paper : hue} />}
      <View style={{ flexShrink: 1, gap: 1 }}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: compact ? 13.5 : 14.5, lineHeight: compact ? 18 : 19, color: on ? color.paper : color.ink }}>{label}</Text>
        {hint ? <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: on ? "rgba(255,253,249,0.82)" : color.ink3 }}>{hint}</Text> : null}
      </View>
      {on && by && by !== "you" ? <View style={{ width: 8, height: 8, borderRadius: 3, marginLeft: "auto", backgroundColor: by === "ai" ? AI_LIME : "rgba(255,255,255,0.75)" }} /> : null}
    </Pressable>
  );
}

/* ── Rolling numbers ───────────────────────────────────────── */

const DIGITS = "0123456789".split("");

function Digit({ d, size, style, lineHeight }: { d: number; size: number; style: StyleProp<TextStyle>; lineHeight: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(-d * lineHeight);
  useEffect(() => {
    y.set(reduced ? -d * lineHeight : withTiming(-d * lineHeight, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [d, lineHeight, reduced, y]);
  const col = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <View style={{ height: lineHeight, overflow: "hidden" }}>
      <Animated.View style={col}>
        {DIGITS.map((x) => (
          <Text key={x} style={[style, { fontSize: size, lineHeight, height: lineHeight }]}>
            {x}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/** Text whose digits roll into place when they change ("4 h 30 min"). */
export function Rolling({ text, size, style }: { text: string; size: number; style: StyleProp<TextStyle> }) {
  const lineHeight = Math.round(size * 1.6);
  const chars = text.split("");
  return (
    <View accessible accessibilityLabel={text} style={{ flexDirection: "row", alignItems: "flex-end" }}>
      {chars.map((c, i) => {
        const key = chars.length - i;
        return /\d/.test(c) ? (
          <Digit key={`d${key}`} d={Number(c)} size={size} style={style} lineHeight={lineHeight} />
        ) : (
          <Text key={`c${key}${c}`} style={[style, { fontSize: size, lineHeight, height: lineHeight }]}>
            {c}
          </Text>
        );
      })}
    </View>
  );
}

/* ── Values landing on the ticket card ─────────────────────── */

export type SlotKey = "title" | "tags" | "client" | "priority" | "category" | "team";

/* Each slot's glow count lives outside React state, so a glow redraws only that slot. */
const glows: Record<SlotKey, number> = { title: 0, tags: 0, client: 0, priority: 0, category: 0, team: 0 };
const glowListeners = new Set<() => void>();
const subscribeGlow = (l: () => void) => {
  glowListeners.add(l);
  return () => {
    glowListeners.delete(l);
  };
};

/**
 * A value just arrived in that slot of the ticket card: it glows softly
 * once. (The console flies values across the screen; the phone stays calm.)
 */
export function land(slot: SlotKey) {
  glows[slot]++;
  for (const l of glowListeners) l();
}

/** A slot in the ticket card: a soft tint fades in and out when something lands in it. */
export function Slot({ slot, tone, children, style }: { slot: SlotKey; tone: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const count = useSyncExternalStore(subscribeGlow, () => glows[slot]);
  const reduced = useReducedMotion();
  const o = useSharedValue(0);
  const [first] = useState(count);
  useEffect(() => {
    if (count === first || reduced) return;
    o.set(withSequence(withTiming(1, { duration: 160 }), withTiming(0, { duration: 700 })));
  }, [count, first, reduced, o]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <View style={style}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: -4, right: -4, top: -2, bottom: -2, borderRadius: 8, backgroundColor: tint(tone, 0.16) }, glowStyle]} />
      {children}
    </View>
  );
}

