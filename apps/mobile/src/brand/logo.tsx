import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, ZoomIn } from "react-native-reanimated";
import Svg, { G, Path } from "react-native-svg";
import { CHECK, LETTERS, TICKET } from "./logo-paths";

/* The Snaglist logo, same geometry as the web (apps/web/src/components/brand/logo.tsx). */

const FULL = { x: 532, y: 270, w: 2076, h: 462 };
const MARK = { x: 532, y: 270, w: 620, h: 462 };
const TICKET_T = "translate(539 279) scale(0.277876 0.277876) translate(10.63 16.03)";
const CHECK_T = "translate(737 278) scale(0.498806 0.498805) translate(4.97 2.08)";

/** Letters in reading order, so they rise left to right. */
const ORDERED = LETTERS.map((d) => ({ d, x: Number.parseFloat(d.slice(2)) })).sort((a, b) => a.x - b.x);

export function Logo({ width, color, wordmark = true }: { width: number; color: string; wordmark?: boolean }) {
  const box = wordmark ? FULL : MARK;
  return (
    <Svg width={width} height={(width * box.h) / box.w} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} fill={color}>
      <G transform={TICKET_T}>
        {TICKET.map((d) => (
          <Path key={d.slice(0, 24)} d={d} />
        ))}
      </G>
      <G transform={CHECK_T}>
        <Path d={CHECK} />
        {wordmark && LETTERS.map((d) => <Path key={d.slice(0, 24)} d={d} />)}
      </G>
    </Svg>
  );
}

/**
 * The logo drawing itself: the mark wipes in left to right, the check
 * pops in, then the letters rise one after another. With reduced motion
 * it simply appears.
 */
export function AnimatedLogo({ width, color, delay = 0, wordmark = true }: { width: number; color: string; delay?: number; wordmark?: boolean }) {
  const reduced = useReducedMotion();
  const box = wordmark ? FULL : MARK;
  const height = (width * box.h) / box.w;
  const viewBox = `${box.x} ${box.y} ${box.w} ${box.h}`;
  const markWidth = (width * MARK.w) / box.w;

  const wipe = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    wipe.set(withDelay(delay, withTiming(1, { duration: 620, easing: Easing.bezier(0.22, 0.8, 0.24, 1) })));
  }, [delay, reduced, wipe]);
  const wipeStyle = useAnimatedStyle(() => ({ width: markWidth * wipe.get() }));

  const layer = { position: "absolute" as const, left: 0, top: 0, width, height };

  return (
    <View style={{ width, height }} accessible accessibilityRole="image" accessibilityLabel="Snaglist">
      {/* The sheet, wiped in */}
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, height, overflow: "hidden" }, wipeStyle]}>
        <Svg width={width} height={height} viewBox={viewBox} fill={color}>
          <G transform={TICKET_T}>
            {TICKET.map((d) => (
              <Path key={d.slice(0, 24)} d={d} />
            ))}
          </G>
        </Svg>
      </Animated.View>
      {/* The check, popping in */}
      <Animated.View entering={ZoomIn.delay(delay + 480).springify().damping(11)} style={layer}>
        <Svg width={width} height={height} viewBox={viewBox} fill={color}>
          <G transform={CHECK_T}>
            <Path d={CHECK} />
          </G>
        </Svg>
      </Animated.View>
      {/* The letters, rising in turn */}
      {wordmark &&
        ORDERED.map(({ d }, i) => (
          <Animated.View key={d.slice(0, 24)} entering={FadeInDown.delay(delay + 620 + i * 55).duration(420)} style={layer}>
            <Svg width={width} height={height} viewBox={viewBox} fill={color}>
              <G transform={CHECK_T}>
                <Path d={d} />
              </G>
            </Svg>
          </Animated.View>
        ))}
    </View>
  );
}
