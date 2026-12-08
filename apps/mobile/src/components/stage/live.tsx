import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Square } from "@/components/person-select";
import { Icon } from "@/components/ui";
import type { Person } from "@/lib/data";
import { kitFor } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import type { Desk, Level } from "@/lib/ticket-intake";
import { duration, PRIORITY } from "@/lib/tickets";
import { DESK_LOOK } from "./desks";
import { Rolling, Slot, tint, type By } from "./kit";

/*
 * The ticket, building itself while you go: a holographic paper card at
 * the top of the stage. Every value lands in its own slot (and the slot
 * rings when one flies in). A line along the bottom fills as it gets
 * clearer.
 */

export function LiveTicket({
  desk,
  title,
  titleBy,
  tags,
  client,
  place,
  caller,
  priority,
  slaMinutes,
  theirSla,
  category,
  team,
  score,
}: {
  desk: Desk;
  title: string;
  titleBy: By;
  tags: string[];
  client: { id: string | null; name: string } | null;
  place: string | null;
  caller: string | null;
  priority: Level;
  slaMinutes: number;
  theirSla: boolean;
  category: string | null;
  team: Person[];
  score: number;
}) {
  const look = DESK_LOOK[desk];
  const p = PRIORITY[priority];
  const reduced = useReducedMotion();
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.set(reduced ? score : withTiming(score, { duration: 500, easing: Easing.out(Easing.cubic) }));
  }, [score, reduced, fill]);
  const bar = useAnimatedStyle(() => ({ width: `${Math.max(2, Math.min(100, fill.get()))}%` }));
  return (
    <Animated.View
      entering={FadeIn.duration(250)}
      exiting={FadeOut.duration(150)}
      accessibilityLabel="The ticket so far"
      style={{
        borderRadius: 22,
        overflow: "hidden",
        backgroundColor: "rgba(255,253,249,0.94)",
        backgroundImage: `linear-gradient(115deg, ${tint("#ffffff", 0)} 40%, ${tint(look.hue, 0.1)} 100%)`,
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.95)",
        boxShadow: "0px 16px 30px -20px rgba(0,0,0,0.55), inset 0px 1px 0px 0px #ffffff",
      }}
    >
      <View style={{ paddingHorizontal: 14, paddingTop: 11, paddingBottom: 12, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, backgroundColor: look.hue }}>
            <Icon name={look.icon} size={12} color={color.paper} strokeWidth={2} />
            <Text style={{ fontFamily: font.uiBold, fontSize: 11, letterSpacing: 0.6, color: color.paper }}>{look.label.toUpperCase()}</Text>
          </View>
          <Text style={{ fontFamily: font.mono, fontSize: 11.5, color: color.ink3 }}>SNG-····</Text>
          <View style={{ flex: 1 }} />
          <Slot slot="priority" tone={p.tone}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: tint(p.tone, 0.1), borderWidth: 1, borderColor: tint(p.tone, 0.3) }}>
              <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: p.tone }} />
              <Text style={{ fontFamily: font.uiBold, fontSize: 11.5, color: p.tone }}>{p.label}</Text>
              <Rolling text={duration(slaMinutes)} size={11} style={{ fontFamily: font.monoMedium, color: p.tone }} />
              {theirSla && <Text style={{ fontFamily: font.uiSemibold, fontSize: 10, color: p.tone }}>theirs</Text>}
            </View>
          </Slot>
        </View>

        <Slot slot="title" tone={look.hue}>
          {title ? (
            <Animated.Text key={titleBy === "ai" ? `ai-${title}` : "title"} entering={FadeIn.duration(220)} style={{ fontFamily: font.display, fontSize: 18, lineHeight: 23, color: color.ink }}>
              {title}
              {titleBy === "ai" ? <Text style={{ color: "#4b3fd1" }}> ·</Text> : null}
            </Animated.Text>
          ) : (
            <Text style={{ fontFamily: font.displayItalic, fontSize: 17, lineHeight: 22, color: "#a2aba7" }}>The title writes itself as you go…</Text>
          )}
        </Slot>

        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 6 }}>
          <Slot slot="client" tone={client?.id ? kitFor(client.id).bg : look.hue}>
            {client ? (
              <Animated.View key={client.name} entering={FadeIn.duration(220)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ width: 18, height: 18, borderRadius: 6, backgroundColor: client.id ? kitFor(client.id).bg : color.sand400 }} />
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>{[client.name, place, caller].filter(Boolean).join(" · ")}</Text>
              </Animated.View>
            ) : (
              <Text style={{ fontFamily: font.ui, fontSize: 13, color: "#a2aba7" }}>No client yet</Text>
            )}
          </Slot>
          <Slot slot="category" tone={look.hue}>
            {category ? <Text style={{ fontFamily: font.uiSemibold, fontSize: 12.5, color: look.hue }}>{category}</Text> : <View style={{ width: 1, height: 16 }} />}
          </Slot>
        </View>

        {(tags.length > 0 || team.length > 0) && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Slot slot="tags" tone={look.hue} style={{ flex: 1 }}>
            {tags.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {tags.slice(0, 3).map((t) => (
                  <Animated.View key={t} entering={FadeIn.duration(200)} style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tint(look.hue, 0.12) }}>
                    <Text style={{ fontFamily: font.uiMedium, fontSize: 11.5, color: look.hue }}>{t}</Text>
                  </Animated.View>
                ))}
                {tags.length > 3 && <Text style={{ fontFamily: font.uiMedium, fontSize: 11.5, color: color.ink3 }}>{`+${tags.length - 3}`}</Text>}
              </View>
            ) : null}
          </Slot>
          <Slot slot="team" tone={look.hue}>
            {team.length ? (
              <View style={{ flexDirection: "row" }}>
                {team.slice(0, 4).map((m, i) => (
                  <View key={m.id} style={{ marginLeft: i ? -6 : 0 }}>
                    <Square person={m} size={24} ring="#fffdf9" />
                  </View>
                ))}
              </View>
            ) : null}
          </Slot>
        </View>
        )}
      </View>
      <View style={{ height: 4, backgroundColor: tint(look.hue, 0.12) }}>
        <Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: look.hue, }, bar]} />
      </View>
    </Animated.View>
  );
}
