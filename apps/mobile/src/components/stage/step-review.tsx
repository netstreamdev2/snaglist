import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { PhotoTray, VoiceNote, VoiceRecorder } from "@/components/attachments";
import { Icon } from "@/components/ui";
import type { LocalFile } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";
import { GroupLabel, paper, Rolling, StepHeading, tint } from "./kit";

/*
 * Step 6, check and log: the ticket in one look (tap a line to go back to
 * it), how clear it is, what's missing, photos and a voice note. Once it's
 * logged: a quiet confirmation with the new number and whose phone it's
 * on now, then the ticket opens.
 */

export type ReviewLine = { key: string; label: string; step: string; ok: boolean; value: string; sub?: string; tone?: string };
export type Missing = { key: string; label: string; step: string };

const ACircle = Animated.createAnimatedComponent(Circle);

export function ReviewStep({
  hue,
  lines,
  missing,
  score,
  onJump,
  photos,
  onPhotos,
  voices,
  onVoices,
  onError,
  error,
}: {
  hue: string;
  lines: ReviewLine[];
  missing: Missing[];
  score: number;
  onJump: (step: string) => void;
  photos: LocalFile[];
  onPhotos: (p: LocalFile[]) => void;
  voices: LocalFile[];
  onVoices: (v: LocalFile[]) => void;
  onError: (e: string) => void;
  error: string | null;
}) {
  return (
    <View style={{ gap: 14 }}>
      <StepHeading n={6} title="Check and log" sub="Tap any line to change it." />

      <View style={[paper, { padding: 14, flexDirection: "row", alignItems: "center", gap: 14 }]}>
        <ScoreRing score={score} hue={hue} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={{ fontFamily: font.display, fontSize: 19, lineHeight: 24, color: color.ink }}>{score >= 85 ? "Clear enough to act on." : score >= 60 ? "Nearly there." : "A few gaps."}</Text>
          {missing.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
              {missing.map((m) => (
                <Pressable key={m.key} onPress={() => onJump(m.step)} accessibilityRole="button" accessibilityLabel={`Missing: ${m.label}. Go to it.`} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: color.amberBg, borderWidth: 1, borderColor: color.amberEdge }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: color.amberInk }}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink3 }}>Everything a technician needs is on it.</Text>
          )}
        </View>
      </View>

      <View style={[paper, { paddingVertical: 4 }]}>
        {lines.map((l, i) => (
          <Pressable
            key={l.key}
            onPress={() => {
              void Haptics.selectionAsync();
              onJump(l.step);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${l.label}: ${l.value}. Change it.`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: pressed ? tint(hue, 0.06) : "transparent", borderTopWidth: i ? 1 : 0, borderTopColor: color.sand200 })}
          >
            <View style={{ width: 22, height: 22, marginTop: 2, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: l.ok ? hue : color.amberBg, borderWidth: l.ok ? 0 : 1, borderColor: color.amberEdge }}>
              {l.ok ? <Icon name="Check" size={13} color={color.paper} strokeWidth={2.6} /> : <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: color.amberLine }} />}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: font.uiBold, fontSize: 11, letterSpacing: 0.9, color: color.ink3 }}>{l.label.toUpperCase()}</Text>
              <Text style={{ fontFamily: l.key === "writeup" ? font.display : font.uiSemibold, fontSize: l.key === "writeup" ? 17 : 14.5, lineHeight: l.key === "writeup" ? 22 : 20, color: l.tone ?? color.ink }}>{l.value}</Text>
              {l.sub ? <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.ink3 }}>{l.sub}</Text> : null}
            </View>
            <Icon name="ChevronRight" size={15} color={color.ink3} />
          </Pressable>
        ))}
      </View>

      <View style={[paper, { padding: 14, gap: 12 }]}>
        <GroupLabel>{photos.length ? `Photos · ${photos.length}` : "Photos · show the problem"}</GroupLabel>
        <PhotoTray photos={photos} onChange={onPhotos} onError={onError} />
        <GroupLabel>Voice note · explain it quickly</GroupLabel>
        <View style={{ gap: 6 }}>
          {voices.map((v, i) => (
            <VoiceNote key={v.uri} uri={v.uri} durationMs={v.durationMs ?? null} onRemove={() => onVoices(voices.filter((_, j) => j !== i))} />
          ))}
          {voices.length < 3 && <VoiceRecorder onDone={(f) => onVoices([...voices, f])} onError={onError} />}
        </View>
      </View>

      {error && (
        <Animated.View entering={FadeIn} style={{ padding: 12, borderRadius: 14, backgroundColor: "#fbe9e6", borderWidth: 1, borderColor: "#f0c2bb" }}>
          <Text style={{ fontFamily: font.uiMedium, fontSize: 14, lineHeight: 19, color: color.breach }}>{error}</Text>
        </Animated.View>
      )}
    </View>
  );
}

/** How clear the ticket is, 0–100, as a ring that fills. */
function ScoreRing({ score, hue }: { score: number; hue: string }) {
  const reduced = useReducedMotion();
  const R = 26;
  const C = 2 * Math.PI * R;
  const p = useSharedValue(reduced ? score / 100 : 0);
  useEffect(() => {
    p.set(reduced ? score / 100 : withTiming(score / 100, { duration: 500, easing: Easing.out(Easing.cubic) }));
  }, [score, reduced, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: C * (1 - p.get()) }));
  const tone = score >= 85 ? hue : score >= 60 ? color.risk : color.breach;
  return (
    <View style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
      <Svg width={64} height={64} viewBox="0 0 64 64" style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={32} cy={32} r={R} stroke={color.sand200} strokeWidth={6} fill="none" />
        <ACircle cx={32} cy={32} r={R} stroke={tone} strokeWidth={6} fill="none" strokeLinecap="round" strokeDasharray={`${C} ${C}`} animatedProps={props} />
      </Svg>
      <Rolling text={String(score)} size={16} style={{ fontFamily: font.monoMedium, color: color.ink }} />
    </View>
  );
}

/* ── Logged ──────────────────────────────────────────────── */

/** A quiet confirmation over the stage: the check, the new number, whose phone it's on. Tap to open it now. */
export function Finale({ number, told, onDone }: { number: number; told: string; onDone: () => void }) {
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const t = setTimeout(onDone, 1800);
    return () => clearTimeout(t);
    // Shown once; it opens the ticket by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel={`Logged as SNG-${number}. ${told} Open it.`} style={StyleSheet.absoluteFill}>
      <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(5,16,13,0.72)", alignItems: "center", justifyContent: "center", padding: 28 }]}>
        <View style={[paper, { width: "100%", maxWidth: 360, alignItems: "center", gap: 12, paddingVertical: 28, paddingHorizontal: 22 }]}>
          <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700 }}>
            <Icon name="Check" size={28} color={color.paper} strokeWidth={2.4} />
          </View>
          <Text style={{ fontFamily: font.display, fontSize: 30, lineHeight: 36, color: color.ink }}>Logged</Text>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 20, color: color.forest700 }}>{`SNG-${number}`}</Text>
          <Text style={{ textAlign: "center", fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: color.ink2 }}>{told}</Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}
