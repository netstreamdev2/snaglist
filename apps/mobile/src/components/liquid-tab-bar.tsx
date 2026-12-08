import { router, type Tabs } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Frost, Sheen, type GlassTarget } from "@/components/glass";
import { Icon, type IconName } from "@/components/ui";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";

/*
 * The floating liquid-glass tab bar (2026-12-05, the user: "more liquid
 * glass… frostily shining… make it round").
 *
 * Real frost needs the bar to sit outside what it blurs, so the Tabs
 * navigator renders a bridge (no pixels) that hands its state to this bar,
 * which the tabs layout draws above the screens: they slide under the
 * frost. A droplet of lighter glass marks the tab you're on and stretches
 * like liquid on its way to the next one; a light sweeps across now and
 * then (softly: the phone stays calm). The "+" is a round glass orb raised
 * over its own slot in the middle.
 *
 * 2026-12-08 (the user: "what is that crappy tabs"): two tabs either side of
 * the orb (Today · Tickets · + · Tasks · Me), so it sits in the true centre;
 * Chat moved to Today's top bar beside Snag AI and the bell (its screen is
 * still a tab route, just not drawn here). The bar is a rounded rectangle,
 * not a capsule (never pills), and the droplet sits well inside its corners.
 */

/** The tab bar props, taken from expo-router's own Tabs (its navigation types are internal). */
export type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

type BarState = { index: number; routes: { key: string; name: string }[]; go: (key: string) => void };

let current: BarState | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => current;

/** Rendered by the Tabs navigator in place of a bar: passes the state out, draws nothing. */
export function TabBarBridge({ state, navigateToTab }: BottomTabBarProps) {
  useLayoutEffect(() => {
    current = { index: state.index, routes: state.routes.map((r) => ({ key: r.key, name: r.name })), go: navigateToTab };
    for (const l of listeners) l();
  }, [state.index, state.routes, navigateToTab]);
  return null;
}

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: "Today", icon: "Overview" },
  tickets: { label: "Tickets", icon: "Ticket" },
  tasks: { label: "Tasks", icon: "Tasks" },
  me: { label: "Me", icon: "Badge" },
};

/** Tab routes that exist but aren't drawn in the bar (opened from elsewhere). */
const HIDDEN = new Set(["chat"]);

const BAR = 64;
/** Rounded, not a capsule: well under half the bar's height. */
const RADIUS = 22;
const DROP_INSET = 7;
const ORB = 58;
const RAISE = 18;
/** The room the orb's slot takes in the bar; the tabs share the rest equally. */
const ORB_SLOT = ORB + 16;

/** The bar itself, drawn by the tabs layout above the screens (outside the blur target). */
export function LiquidTabBar({ target }: { target: GlassTarget }) {
  const bar = useSyncExternalStore(subscribe, snapshot);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const all = bar?.routes ?? [];
  const routes = all.filter((r) => !HIDDEN.has(r.name));
  // The tab you're on among the drawn ones (-1 on a hidden one such as Chat: no droplet).
  const index = routes.findIndex((r) => r.key === all[bar?.index ?? 0]?.key);
  // Each tab's place in the bar: equal widths, the orb's slot a fixed gap.
  const hasOrb = routes.some((r) => r.name === "new");
  const tabCount = routes.filter((r) => r.name !== "new").length;
  const each = tabCount && w ? (w - (hasOrb ? ORB_SLOT : 0)) / tabCount : 0;
  const slots: { x: number; width: number }[] = [];
  for (const r of routes) {
    const x = slots.length ? slots[slots.length - 1]!.x + slots[slots.length - 1]!.width : 0;
    slots.push({ x, width: r.name === "new" ? ORB_SLOT : each });
  }
  const orbIndex = routes.findIndex((r) => r.name === "new");
  const orbCentre = orbIndex >= 0 && each ? slots[orbIndex]!.x + ORB_SLOT / 2 : null;
  const slotKey = slots.map((sl) => `${Math.round(sl.x)}:${Math.round(sl.width)}`).join(",");

  // The droplet's two edges move on different springs: the leading edge
  // races ahead, the trailing one follows, so it stretches and settles.
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const placed = useRef(false);
  const was = useRef(index);
  useEffect(() => {
    if (!each) return;
    const slot = slots[index];
    if (!slot) return;
    const L = slot.x + DROP_INSET;
    const R = slot.x + slot.width - DROP_INSET;
    if (!placed.current || reduced) {
      left.set(L);
      right.set(R);
      placed.current = true;
    } else if (was.current !== index && was.current >= 0) {
      const toRight = index > was.current;
      const lead = { damping: 19, stiffness: 360, mass: 0.7 };
      const trail = { damping: 15, stiffness: 140, mass: 0.9 };
      left.set(withSpring(L, toRight ? trail : lead));
      right.set(withSpring(R, toRight ? lead : trail));
    } else {
      left.set(L);
      right.set(R);
    }
    was.current = index;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- slotKey stands for slots
  }, [index, each, slotKey, reduced, left, right]);
  const drop = useAnimatedStyle(() => {
    const width = Math.max(0, right.get() - left.get());
    const stretch = each ? Math.min(1, Math.max(0, width - (each - DROP_INSET * 2)) / each) : 0;
    return { left: left.get(), width, transform: [{ scaleY: 1 - stretch * 0.16 }] };
  });

  if (!bar) return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 14, right: 14, bottom: insets.bottom + 10, height: BAR + RAISE }}>
      {/* Shadow under the glass (the frost itself clips, so the shadow lives on a holder) */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BAR, borderRadius: RADIUS, boxShadow: "0px 22px 40px -18px rgba(16,36,31,0.5), 0px 2px 6px 0px rgba(16,36,31,0.06)" }}>
        <Frost target={target} intensity={85} tint="light" style={{ flex: 1, borderRadius: RADIUS, overflow: "hidden" }}>
          {/* The liquid: a paper wash brighter at the top, so the bar reads as a lens */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(255,253,249,0.34)", backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0.1) 55%, rgba(255,255,255,0.24) 100%)" }]} />
          <Sheen every={15000} delay={4000} strength={0.35} />
          <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flex: 1, flexDirection: "row" }}>
            {each > 0 && index >= 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: "absolute",
                    top: DROP_INSET,
                    bottom: DROP_INSET,
                    borderRadius: RADIUS - DROP_INSET,
                    backgroundColor: "rgba(26,79,67,0.1)",
                    backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.2) 100%)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.95)",
                    boxShadow: "inset 0px -2px 6px 0px rgba(26,79,67,0.12), 0px 6px 14px -8px rgba(26,79,67,0.45)",
                  },
                  drop,
                ]}
              />
            )}
            {routes.map((route, i) => {
              if (route.name === "new") return <View key={route.key} style={{ width: ORB_SLOT }} />;
              const tab = TABS[route.name] ?? { label: route.name, icon: "Overview" as IconName };
              const active = index === i;
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={tab.label}
                  onPress={() => {
                    if (active) return;
                    void Haptics.selectionAsync();
                    bar.go(route.key);
                  }}
                  style={{ width: each, alignItems: "center", justifyContent: "center", gap: 3 }}
                >
                  <Icon name={tab.icon} size={22} color={active ? color.forest700 : color.ink2} strokeWidth={active ? 1.9 : 1.6} />
                  <Text style={{ fontFamily: active ? font.uiBold : font.uiMedium, fontSize: 11, color: active ? color.forest800 : color.ink2 }}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Frost>
        {/* The rim: a bright edge on top, a faint one below, over the frost */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: RADIUS, borderWidth: 1, borderColor: "rgba(255,255,255,0.8)", boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.95), inset 0px -1px 0px 0px rgba(16,36,31,0.06)" }]} />
      </View>
      <NewTicketOrb centre={orbCentre} />
    </View>
  );
}

/**
 * The round "new ticket" orb: forest glass with a specular highlight, raised
 * over the middle of the bar. Calm (the user wants the phone serious): it
 * dims a touch when pressed, no loops.
 */
function NewTicketOrb({ centre }: { centre: number | null }) {
  return (
    <View pointerEvents="box-none" style={centre === null ? { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" } : { position: "absolute", top: 0, left: centre - ORB / 2, width: ORB }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log a new ticket"
        hitSlop={10}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          router.push("/new-ticket");
        }}
        style={({ pressed }) => ({
          width: ORB,
          height: ORB,
          borderRadius: ORB / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: color.forest700,
          backgroundImage: "radial-gradient(circle at 34% 28%, #5c9a88 0%, #24604f 38%, #143f35 78%, #0f3029 100%)",
          borderWidth: 1.5,
          borderColor: "rgba(255,255,255,0.55)",
          boxShadow: "inset 0px -6px 12px 0px rgba(5,20,16,0.45), 0px 12px 22px -8px rgba(26,79,67,0.75)",
          opacity: pressed ? 0.85 : 1,
        })}
      >
        {/* Specular highlight across the top, like light on a drop of glass */}
        <View pointerEvents="none" style={{ position: "absolute", top: 4, left: ORB * 0.2, width: ORB * 0.6, height: ORB * 0.36, borderRadius: ORB, backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 100%)" }} />
        <Icon name="Plus" size={28} color={color.paper} strokeWidth={2.3} />
      </Pressable>
    </View>
  );
}

/** Frosted glass under the status bar, so scrolled content blurs away under the clock. */
export function StatusFrost({ target }: { target: GlassTarget }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top + 4 }}>
      <Frost target={target} intensity={60} tint="light" style={{ flex: 1 }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(246,241,232,0.45)" }]} />
      </Frost>
    </View>
  );
}

