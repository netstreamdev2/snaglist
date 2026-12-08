import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";
import { IMPACTS, MATRIX, SINCE, URGENCIES, type Impact, type Level, type Since, type Urgency } from "@/lib/ticket-intake";
import { duration, PRIORITIES, PRIORITY } from "@/lib/tickets";
import { ByMark, Choice, GroupLabel, paper, Rolling, StepHeading, tint, type By, type ViewInstance } from "./kit";

/*
 * Step 2, how bad: who's affected × whether they can work gives the
 * priority (the same matrix for everyone, so two people logging the same
 * fault get the same answer). The priority and its SLA follow as you pick.
 */

export type PriorityBy = "you" | "matrix" | "guess" | "default";

export function BadStep({
  hue,
  impact,
  impactBy,
  onImpact,
  urgency,
  urgencyBy,
  onUrgency,
  since,
  sinceBy,
  onSince,
  priority,
  priorityBy,
  priorityWhy,
  onPriority,
  slaMinutes,
  theirSla,
  dueText,
}: {
  hue: string;
  impact: Impact | null;
  impactBy: By;
  onImpact: (i: Impact | null, from: ViewInstance | null) => void;
  urgency: Urgency | null;
  urgencyBy: By;
  onUrgency: (u: Urgency | null, from: ViewInstance | null) => void;
  since: Since | null;
  sinceBy: By;
  onSince: (s: Since | null) => void;
  priority: Level;
  priorityBy: PriorityBy;
  priorityWhy: string;
  onPriority: (p: Level) => void;
  slaMinutes: number;
  theirSla: boolean;
  dueText: string;
}) {
  const p = PRIORITY[priority];
  return (
    <View style={{ gap: 14 }}>
      <StepHeading n={2} title="How bad is it?" sub="Who's affected and whether they can work set the priority. Same answer for everyone." />

      <View style={[paper, { padding: 14, gap: 10 }]}>
        <GroupLabel right={<ByMark by={impactBy} />}>Who&apos;s affected?</GroupLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {IMPACTS.map((x) => (
            <Choice key={x.key} style={{ width: "48.5%" }} label={x.label} hint={x.hint} on={impact === x.key} by={impact === x.key ? impactBy : null} hue={hue} onPress={(v) => onImpact(impact === x.key ? null : x.key, v)} />
          ))}
        </View>
      </View>

      <View style={[paper, { padding: 14, gap: 10 }]}>
        <GroupLabel right={<ByMark by={urgencyBy} />}>Can they work?</GroupLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {URGENCIES.map((x) => (
            <Choice key={x.key} style={{ width: "48.5%" }} label={x.label} hint={x.hint} on={urgency === x.key} by={urgency === x.key ? urgencyBy : null} hue={hue} onPress={(v) => onUrgency(urgency === x.key ? null : x.key, v)} />
          ))}
        </View>
      </View>

      {/* The verdict: the priority, its SLA and why */}
      <View style={{ borderRadius: 24, padding: 16, gap: 14, backgroundColor: "rgba(255,253,249,0.95)", borderWidth: 2, borderColor: tint(p.tone, 0.45), boxShadow: "0px 16px 30px -20px rgba(0,0,0,0.55)" }}>
        <View style={{ flexDirection: "row", gap: 14 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.1, color: color.ink3 }}>PRIORITY</Text>
            <Animated.Text key={priority} entering={FadeIn.duration(200)} style={{ fontFamily: font.display, fontSize: 34, lineHeight: 40, color: p.tone }}>
              {p.label}
            </Animated.Text>
            <View style={{ flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap", gap: 6 }}>
              <Text style={{ fontFamily: font.uiMedium, fontSize: 14, color: color.ink2 }}>Fix within</Text>
              <Rolling text={duration(slaMinutes)} size={15} style={{ fontFamily: font.monoMedium, color: color.ink }} />
            </View>
            <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>{`Due ${dueText}${theirSla ? " · their contract's time" : ""}`}</Text>
          </View>
          <Matrix impact={impact} urgency={urgency} />
        </View>
        <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink2 }}>{priorityWhy}</Text>

        <View style={{ gap: 8 }}>
          <GroupLabel right={<ByMark by={sinceBy} />}>Since when?</GroupLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {SINCE.map((x) => (
              <Choice key={x.key} compact label={x.label} on={since === x.key} by={since === x.key ? sinceBy : null} hue={hue} onPress={() => onSince(since === x.key ? null : x.key)} />
            ))}
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <GroupLabel right={priorityBy === "you" ? <ByMark by="you" /> : undefined}>Or set it yourself</GroupLabel>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {PRIORITIES.map((x) => {
              const on = priority === x && priorityBy === "you";
              const t = PRIORITY[x];
              return (
                <Pressable
                  key={x}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onPriority(x);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: priority === x }}
                  accessibilityLabel={t.label}
                  style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, paddingVertical: 6, backgroundColor: on ? t.tone : priority === x ? tint(t.tone, 0.14) : tint(t.tone, 0.06), borderWidth: 1, borderColor: tint(t.tone, priority === x ? 0.7 : 0.25), opacity: pressed ? 0.8 : 1 })}
                >
                  <Text adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.75} style={{ fontFamily: font.uiBold, fontSize: 11.5, color: on ? color.paper : t.tone }}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

/** The 4 × 4 matrix: rows are who's affected, columns whether they can work; the cell they meet lights up. */
function Matrix({ impact, urgency }: { impact: Impact | null; urgency: Urgency | null }) {
  const CELL = 17;
  const GAP = 3;
  const row = impact ? IMPACTS.findIndex((x) => x.key === impact) : -1;
  const col = urgency ? URGENCIES.findIndex((x) => x.key === urgency) : -1;
  return (
    <View accessible accessibilityLabel="Impact by urgency matrix" style={{ alignItems: "center", gap: 4 }}>
      <View style={{ gap: GAP }}>
        {IMPACTS.map((i, r) => (
          <View key={i.key} style={{ flexDirection: "row", gap: GAP }}>
            {URGENCIES.map((u, c) => {
              const level = MATRIX[i.key][u.key];
              const lit = r === (row < 0 ? 0 : row) && c === col;
              const cross = (r === row || c === col) && !lit;
              return <Cell key={u.key} size={CELL} tone={PRIORITY[level].tone} lit={lit} cross={cross} />;
            })}
          </View>
        ))}
      </View>
      <Text style={{ fontFamily: font.mono, fontSize: 9, color: color.ink3 }}>impact × urgency</Text>
    </View>
  );
}

function Cell({ size, tone, lit, cross }: { size: number; tone: string; lit: boolean; cross: boolean }) {
  return <View style={{ width: size, height: size, borderRadius: 5, backgroundColor: lit ? tone : tint(tone, cross ? 0.42 : 0.16) }} />;
}
