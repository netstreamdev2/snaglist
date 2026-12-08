import { useEffect } from "react";
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";
import { View } from "react-native";
import { SNAG_AI } from "@/lib/ai-types";

const ARect = Animated.createAnimatedComponent(Rect);

// Same mark as the web (components/brand/ai-mark.tsx): a sharp frame open at
// the top-right, a check running out through the gap, traced through three
// square nodes. While `thinking`, the nodes light in turn along the stroke.
const NODES = [
  { x: 5.6, y: 10.6, d: 0 },
  { x: 9.1, y: 14.1, d: 300 },
  { x: 18.6, y: 4.6, d: 600 },
];

function Node({ x, y, d, thinking, color }: { x: number; y: number; d: number; thinking: boolean; color: string }) {
  const reduced = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (!thinking || reduced) {
      o.set(1);
      return;
    }
    o.set(0.25);
    o.set(withDelay(d, withRepeat(withSequence(withTiming(1, { duration: 450, easing: Easing.out(Easing.quad) }), withTiming(0.25, { duration: 450, easing: Easing.in(Easing.quad) })), -1)));
  }, [thinking, reduced, d, o]);
  const props = useAnimatedProps(() => ({ opacity: o.get() }));
  return <ARect x={x} y={y} width={2.8} height={2.8} fill={color} animatedProps={props} />;
}

/** Snag AI's mark. Never a sparkle. */
export function AiMark({ size = 18, color, thinking = false, node }: { size?: number; color: string; thinking?: boolean; /** The nodes' colour; the stroke's otherwise. */ node?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M3 8V3h5M3 16v5h5M16 21h5v-5" stroke={color} strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" />
      <Path d="M7 12l3.5 3.5L20 6" stroke={color} strokeOpacity={0.55} strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" />
      {NODES.map((n) => (
        <Node key={n.d} {...n} thinking={thinking} color={node ?? color} />
      ))}
    </Svg>
  );
}

/** Snag AI's face: its own violet, the mark in pale lavender, lime nodes (they light in turn while it works). */
export function SnagAvatar({ size = 32, thinking = false }: { size?: number; thinking?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: SNAG_AI.bg, alignItems: "center", justifyContent: "center" }}>
      <AiMark size={Math.round(size * 0.7)} color={SNAG_AI.fg} node={SNAG_AI.node} thinking={thinking} />
    </View>
  );
}
