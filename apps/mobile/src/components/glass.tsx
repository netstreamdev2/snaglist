import { BlurView, type BlurTint } from "expo-blur";
import { createContext, useContext, useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { StyleSheet, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/*
 * The phone's liquid glass (2026-12-05), the same family as the console:
 * frosted panels over a softly lit sand world, forest and sand kept, kits
 * for people.
 *
 * Two kinds of glass:
 * - Real frost (`Frost`): a blur of whatever is behind it, through
 *   expo-blur's Android blur (RenderNode on Android 12+). It needs a
 *   `GlassTarget` (the content it blurs) that it isn't inside of itself,
 *   so it's used where things pass under it: the floating tab bar, the
 *   status bar, sheets.
 * - Panel glass (`glass`, `glassInset`): translucent paper with a light
 *   sweep, a bright rim and a soft shadow. Panels sit over the lit world,
 *   which is soft already, so it shows through as colour without a blur
 *   (and without blurring every card every frame).
 * Always readable: glass that carries text stays mostly paper.
 */

/** A translucent panel: most surfaces. */
export const glass: ViewStyle = {
  backgroundColor: "rgba(255,253,249,0.6)",
  backgroundImage: "linear-gradient(160deg, rgba(255,255,255,0.7) 0%, rgba(255,255,255,0.26) 46%, rgba(255,255,255,0.12) 100%)",
  borderRadius: 22,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.86)",
  boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.95), 0px 16px 32px -18px rgba(16,36,31,0.38), 0px 1px 2px 0px rgba(16,36,31,0.05)",
};

/** Translucent paper inside a panel (rows, tiles): no shadow of its own. */
export const glassInset: ViewStyle = {
  backgroundColor: "rgba(255,253,249,0.55)",
  borderRadius: 16,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.75)",
  boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.85)",
};

/** Deep forest glass: the dark bits (Snag AI, tooltips). */
export const glassDark: ViewStyle = {
  backgroundColor: "rgba(15,46,39,0.92)",
  backgroundImage: "linear-gradient(160deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0) 50%)",
  borderRadius: 22,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.1)",
  boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.14), 0px 18px 36px -18px rgba(10,33,28,0.6)",
};

/** A translucent panel as a component. */
export function Glass({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[glass, style]}>{children}</View>;
}

/** Bottom padding a tab screen needs so its last row clears the floating tab bar and its orb. */
export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return insets.bottom + 116;
}

/* ── Real frost ─────────────────────────────────────────────── */

/** A ref to the BlurTargetView a `Frost` blurs. */
export type GlassTarget = RefObject<ComponentRef<typeof View> | null>;

/** What a `Frost` blurs: the target set by the layout that owns it (the tabs layout). */
export const GlassTargetContext = createContext<GlassTarget | null>(null);

/**
 * Frosted glass that blurs what's behind it. Rounded corners come from
 * `style.borderRadius` (expo-blur clips to it). Without a target (or on
 * Android 11 and older) it falls back to the tint alone.
 */
export function Frost({ children, style, intensity = 70, tint = "light", target }: { children?: ReactNode; style?: StyleProp<ViewStyle>; intensity?: number; tint?: BlurTint; target?: GlassTarget | null }) {
  const context = useContext(GlassTargetContext);
  const blurTarget = target ?? context;
  return (
    <BlurView blurTarget={blurTarget ?? undefined} blurMethod={blurTarget ? "dimezisBlurViewSdk31Plus" : "none"} intensity={intensity} tint={tint} style={[{ overflow: "hidden" }, style]}>
      {children}
    </BlurView>
  );
}

/**
 * A light that sweeps across a glass surface now and then (the "shine"):
 * a soft diagonal band, every `every` ms. Put it inside a parent that
 * clips (overflow hidden, rounded). Reduced motion: no sweep.
 */
export function Sheen({ every = 7000, delay = 1200, strength = 0.55 }: { every?: number; delay?: number; strength?: number }) {
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced || !w) return;
    t.set(withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), withDelay(every, withTiming(0, { duration: 0 }))), -1, false)));
  }, [reduced, w, t, every, delay]);
  const band = Math.max(80, w * 0.45);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -band + t.get() * (w + band * 2) }, { skewX: "-18deg" }] }));
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View
          style={[
            { position: "absolute", top: -20, bottom: -20, left: 0, width: band, backgroundImage: `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,${strength}) 50%, rgba(255,255,255,0) 100%)` },
            style,
          ]}
        />
      )}
    </View>
  );
}

/* ── The lit world behind the glass ─────────────────────────── */

type Light = { color: string; x: number; y: number; size: number; dx: number; dy: number; dur: number };

const LIGHTS: Light[] = [
  { color: "rgba(94,142,126,0.62)", x: -0.42, y: -0.16, size: 1.35, dx: 0.1, dy: 0.06, dur: 23000 },
  { color: "rgba(227,184,116,0.58)", x: 0.42, y: -0.1, size: 1.15, dx: -0.08, dy: 0.08, dur: 27000 },
  { color: "rgba(140,208,202,0.5)", x: 0.05, y: 0.42, size: 1.05, dx: 0.09, dy: -0.07, dur: 31000 },
  { color: "rgba(224,160,172,0.36)", x: -0.38, y: 0.74, size: 0.95, dx: 0.07, dy: -0.05, dur: 29000 },
  { color: "rgba(170,200,236,0.5)", x: 0.55, y: 0.66, size: 1.0, dx: -0.07, dy: -0.06, dur: 33000 },
  { color: "rgba(26,79,67,0.22)", x: 0.2, y: 0.95, size: 0.9, dx: -0.06, dy: -0.08, dur: 37000 },
];

/**
 * The lit world behind the glass: sand with slow, soft lights in house
 * colours (radial gradients, no blur needed). They drift; reduced motion
 * holds them still.
 */
export function GlassWorld() {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: "linear-gradient(180deg, #f7f2e9 0%, #efe6d5 55%, #e9dfcc 100%)" }]}>
      {LIGHTS.map((l, i) => (
        <Drift key={i} light={l} width={width} height={height} />
      ))}
    </View>
  );
}

function Drift({ light, width, height }: { light: Light; width: number; height: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    t.set(withRepeat(withTiming(1, { duration: light.dur, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduced, light.dur, t]);
  const size = width * light.size;
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: t.get() * light.dx * width }, { translateY: t.get() * light.dy * height }, { scale: 1 + t.get() * 0.12 }],
  }));
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: width * light.x,
          top: height * light.y,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundImage: `radial-gradient(circle at center, ${light.color} 0%, transparent 68%)`,
        },
        style,
      ]}
    />
  );
}

/**
 * The lit world as a plain style, for screens pushed over the tabs (they
 * can't share the tabs' drifting lights): the same house-colour lights,
 * held still, painted as one background. Spread it into a screen's root.
 */
export const glassBackdrop: ViewStyle = {
  backgroundColor: "#f4eee2",
  backgroundImage: [
    "radial-gradient(circle at 0% 0%, rgba(94,142,126,0.5) 0%, rgba(94,142,126,0) 55%)",
    "radial-gradient(circle at 100% 6%, rgba(227,184,116,0.46) 0%, rgba(227,184,116,0) 50%)",
    "radial-gradient(circle at 55% 55%, rgba(140,208,202,0.34) 0%, rgba(140,208,202,0) 45%)",
    "radial-gradient(circle at 0% 100%, rgba(224,160,172,0.3) 0%, rgba(224,160,172,0) 50%)",
    "radial-gradient(circle at 100% 96%, rgba(170,200,236,0.4) 0%, rgba(170,200,236,0) 50%)",
    "linear-gradient(180deg, #f7f2e9 0%, #efe6d5 55%, #e9dfcc 100%)",
  ].join(", "),
};

/** Frosted paper for cards and rows on the lit world: mostly paper (always readable), a bright rim, a soft shadow. */
export const frostedPaper = {
  backgroundColor: "rgba(255,253,249,0.74)",
  borderColor: "rgba(255,255,255,0.9)",
  boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.95), 0px 12px 26px -20px rgba(16,36,31,0.4)",
} as const;
