import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Circle, Path, Polygon } from "react-native-svg";
import { KITS, type Kit } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import { glass } from "./glass";
import { ICONS as PORTED } from "./icon-data";
import { EXTRA_ICONS } from "./icon-extra";

const ICONS = { ...PORTED, ...EXTRA_ICONS };

/* ── Text ───────────────────────────────────────────────────── */

const variants = StyleSheet.create({
  display: { fontFamily: font.display, fontSize: 36, lineHeight: 40, color: color.ink, letterSpacing: -0.6 },
  title: { fontFamily: font.display, fontSize: 23, lineHeight: 28, color: color.ink, letterSpacing: -0.2 },
  body: { fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: color.ink2 },
  strong: { fontFamily: font.uiSemibold, fontSize: 15, lineHeight: 20, color: color.ink },
  small: { fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 },
  label: { fontFamily: font.mono, fontSize: 10, lineHeight: 14, letterSpacing: 1.1, color: color.ink3, textTransform: "uppercase" },
  band: { fontFamily: font.uiBlack, fontSize: 18, lineHeight: 21, letterSpacing: 0.3, textTransform: "uppercase" },
  mono: { fontFamily: font.monoMedium, fontSize: 12, color: color.ink },
});

export function T({ v = "body", style, ...p }: TextProps & { v?: keyof typeof variants }) {
  return <Text {...p} style={[variants[v], style]} />;
}

/* ── Icons (our own set, ported from the web) ───────────────── */

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color: c = color.ink, strokeWidth = 1.6 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={strokeWidth} strokeLinecap="square" strokeLinejoin="miter" strokeMiterlimit={10}>
      {ICONS[name].map((el, i) => {
        const e = el as { tag: string; accent: boolean; d?: string; cx?: string; cy?: string; r?: string; fill?: string; stroke?: string };
        const accent = e.accent ? { fill: c, fillOpacity: 0.16, stroke: "none" } : {};
        const fill = e.fill === "currentColor" ? { fill: c } : e.fill ? { fill: e.fill } : {};
        const stroke = e.stroke === "none" ? { stroke: "none" } : {};
        if (e.tag === "circle") return <Circle key={i} cx={e.cx} cy={e.cy} r={e.r} {...fill} {...stroke} {...accent} />;
        return <Path key={i} d={e.d} {...fill} {...stroke} {...accent} />;
      })}
    </Svg>
  );
}

/* ── Surfaces ───────────────────────────────────────────────── */

/** A frosted glass panel (2026-12-05; it was a sharp paper rectangle). */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[glass, { borderRadius: 20 }, style]}>{children}</View>;
}

export function Button({
  label,
  icon,
  tone = "forest",
  style,
  ...p
}: PressableProps & { label: string; icon?: IconName; tone?: "forest" | "ghost" | "danger"; style?: StyleProp<ViewStyle> }) {
  const fg = tone === "forest" ? color.paper : tone === "danger" ? color.breach : color.ink;
  return (
    <Pressable
      {...p}
      style={({ pressed }) => [
        { minHeight: 48, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16 },
        tone === "forest"
          ? { backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #3d7364 0%, #1a4f43 60%)", boxShadow: "0px 12px 24px -12px rgba(26,79,67,0.8)" }
          : { backgroundColor: "rgba(255,253,249,0.85)", borderWidth: 1, borderColor: "rgba(16,36,31,0.1)", borderRadius: 16, overflow: "hidden" },
        pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] },
        p.disabled && { opacity: 0.5 },
        style,
      ]}
    >
      {icon && <Icon name={icon} size={18} color={fg} />}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: fg }}>{label}</Text>
    </Pressable>
  );
}

/** A small rounded tag (never a pill). */
export function Tag({ label, kit, style }: { label: string; kit?: Kit; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: 7, height: 22, justifyContent: "center", borderRadius: 7, borderWidth: 1, borderColor: kit ? kit.bg : "rgba(16,36,31,0.1)", backgroundColor: kit ? kit.bg : "rgba(255,253,249,0.8)" }, style]}>
      <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, letterSpacing: 0.9, textTransform: "uppercase", color: kit ? kit.fg : color.ink2 }}>{label}</Text>
    </View>
  );
}

/** Initials on a rounded tile in the person's kit. */
export function Avatar({ name, kit, size = 40 }: { name: string; kit: Kit; size?: number }) {
  const initials =
    name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: font.uiBold, fontSize: size * 0.36, color: kit.fg }}>{initials}</Text>
    </View>
  );
}

/* ── The band (experimental kits) ───────────────────────────── */

const [FOREST, SAND] = [KITS[0]!, KITS[9]!];
const isHouse = (k: Kit) => k === FOREST || k === SAND;

/** How different two kits look (weighted RGB distance). Under about 115 the split between them gets lost. */
function apart(a: Kit, b: Kit) {
  const [r1, g1, b1, r2, g2, b2] = [a, b].flatMap((k) => [1, 3, 5].map((i) => parseInt(k.bg.slice(i, i + 2), 16))) as [number, number, number, number, number, number];
  const r = (r1 + r2) / 2;
  return Math.sqrt((2 + r / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - r) / 256) * (b1 - b2) ** 2);
}

/** Two kits side by side never blend: when they're too close, a house colour steps in, and the person keeps theirs. */
function pairKits(a: Kit, b: Kit): [Kit, Kit] {
  if (apart(a, b) >= 115) return [a, b];
  if (isHouse(a)) return [b === SAND ? FOREST : SAND, b];
  return [a, SAND];
}

/**
 * A full-width band in two kits with a slanted split: the left kit for
 * who, the right kit for what. Names are uppercase and heavy; the small
 * line under each is the detail.
 */
export function Band({
  left: home,
  right: away,
  height = 58,
  onPress,
  textStyle,
}: {
  left: { kit: Kit; title: string; sub?: string };
  right: { kit: Kit; title: string; sub?: string };
  height?: number;
  onPress?: () => void;
  textStyle?: StyleProp<TextStyle>;
}) {
  const [leftKit, rightKit] = pairKits(home.kit, away.kit);
  const left = { ...home, kit: leftKit };
  const right = { ...away, kit: rightKit };
  const slant = 18;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [{ height, flexDirection: "row", backgroundColor: right.kit.bg, borderRadius: 18, overflow: "hidden", boxShadow: "0px 14px 28px -16px rgba(16,36,31,0.5)" }, pressed && { opacity: 0.9 }]}>
      <View style={{ flex: 1, backgroundColor: left.kit.bg, justifyContent: "center", alignItems: "flex-end", paddingRight: 6, paddingLeft: 12 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.62} style={[variants.band, { color: left.kit.fg, textAlign: "right" }, textStyle]}>
          {left.title}
        </Text>
        {left.sub ? <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.bandSub, { color: left.kit.sub }]}>{left.sub}</Text> : null}
      </View>
      {/* The slanted split: a wedge of the left kit cutting into the right */}
      <Svg width={slant} height={height} viewBox={`0 0 ${slant} ${height}`} preserveAspectRatio="none">
        <Polygon points={`0,0 ${slant},0 0,${height}`} fill={left.kit.bg} />
      </Svg>
      <View style={{ flex: 1, justifyContent: "center", paddingLeft: 10, paddingRight: 12 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.62} style={[variants.band, { color: right.kit.fg }, textStyle]}>
          {right.title}
        </Text>
        {right.sub ? <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.bandSub, { color: right.kit.sub }]}>{right.sub}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bandSub: { fontFamily: font.monoMedium, fontSize: 8.5, letterSpacing: 0.8, textTransform: "uppercase", marginTop: 2 },
});

/** Header for screens pushed over the tabs: a round back button, an eyebrow and a Fraunces title. */
export function ScreenHeader({ title, eyebrow, onBack, right }: { title: string; eyebrow?: string; onBack: () => void; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={({ pressed }) => [{ width: 42, height: 42, alignItems: "center", justifyContent: "center", ...glass, borderRadius: 21 }, pressed && { transform: [{ scale: 0.94 }] }]}>
        <View style={{ transform: [{ rotate: "180deg" }] }}>
          <Icon name="ArrowRight" size={18} color={color.ink} />
        </View>
      </Pressable>
      <View style={{ flex: 1 }}>
        {eyebrow ? <T v="label">{eyebrow}</T> : null}
        <Text style={{ fontFamily: font.display, fontSize: 24, lineHeight: 29, color: color.ink, letterSpacing: -0.3 }}>
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}
