import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type TextInputInstance } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { AiMark } from "@/components/ai-mark";
import { Icon } from "@/components/ui";
import { hearAi } from "@/lib/ai";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";
import type { Desk, Mark, MarkKind } from "@/lib/ticket-intake";
import type { AiStatus } from "@/lib/ticket-ai";
import { DESK_LOOK } from "./desks";
import { AI_LIME, Choice, GroupLabel, paper, Spinner, StepHeading, tint, type By, type ViewInstance } from "./kit";

/*
 * Step 1, what's wrong: type it the way the caller said it (or say it).
 * What's understood is marked in the words as you type: the client, who
 * called, the site, the equipment, what's wrong, how bad, who's affected,
 * since when. Or tap the desk's usual problems.
 */

export type Pick = { key: string; label: string; group: string; on: boolean; by: By };
export type MarkColors = Record<MarkKind, { line: string; name: string }>;

const VOICE = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };
const SPEAK_MS = 60_000;
const PLACEHOLDER: Record<Desk, string> = {
  support: "Type it the way they said it: “Thandi at Jacaranda Crest can't get into her email since this morning…”",
  field: "Type it the way they said it: “No internet at the Ridgeback depot, the whole office is down, router lights are red…”",
  dev: "Type it the way they said it: “The PDF export crashes the app on Android when there are more than 50 trips…”",
};

export function WrongStep({
  orgId,
  desk,
  notes,
  onNotes,
  marks,
  colors,
  status,
  picks,
  onToggle,
}: {
  orgId: string | undefined;
  desk: Desk;
  notes: string;
  onNotes: (v: string) => void;
  marks: Mark[];
  colors: MarkColors;
  status: AiStatus;
  picks: Pick[];
  onToggle: (key: string, from: ViewInstance | null) => void;
}) {
  const hue = DESK_LOOK[desk].hue;
  const input = useRef<TextInputInstance>(null);
  const [focus, setFocus] = useState(false);

  /* Notes as marked spans: the words stay the person's, the marks only colour them. */
  const spans: { text: string; mark: Mark | null }[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.from > at) spans.push({ text: notes.slice(at, m.from), mark: null });
    spans.push({ text: notes.slice(m.from, m.to), mark: m });
    at = m.to;
  }
  if (at < notes.length) spans.push({ text: notes.slice(at), mark: null });
  const kinds = [...new Set(marks.map((m) => m.kind))];

  /* Speaking instead of typing: the words land after anything already typed */
  const dictate = useDictation(orgId, (text) => onNotes(notes.trim() ? `${notes.trimEnd()} ${text}` : text));

  const groups = [...new Set(picks.map((p) => p.group))];
  const onCount = picks.filter((p) => p.on).length;

  return (
    <View style={{ gap: 14 }}>
      <StepHeading n={1} title="What's wrong?" sub="Type it the way they said it, or say it. What I understand lights up." />

      <View style={[paper, { padding: 4, borderColor: focus ? tint(hue, 0.7) : "rgba(255,255,255,0.9)", boxShadow: focus ? `0px 0px 0px 4px ${tint(hue, 0.25)}, 0px 18px 34px -20px rgba(0,0,0,0.6)` : paper.boxShadow }]}>
        <TextInput
          ref={input}
          multiline
          onChangeText={onNotes}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          placeholder={PLACEHOLDER[desk]}
          placeholderTextColor="#9aa39f"
          maxLength={3000}
          accessibilityLabel="What's wrong, in the caller's words"
          style={{ minHeight: 150, maxHeight: 280, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 56, fontFamily: font.ui, fontSize: 16.5, lineHeight: 24, color: color.ink, textAlignVertical: "top" }}
        >
          {spans.map((s, i) =>
            s.mark ? (
              <Text key={i} style={{ backgroundColor: tint(colors[s.mark.kind].line, 0.18), color: colors[s.mark.kind].line, fontFamily: font.uiSemibold }}>
                {s.text}
              </Text>
            ) : (
              <Text key={i}>{s.text}</Text>
            ),
          )}
        </TextInput>
        <View style={{ position: "absolute", left: 12, right: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AiLine status={status} hasNotes={notes.trim().length > 0} dictating={dictate.state} />
          <MicButton hue={hue} d={dictate} onBefore={() => input.current?.blur()} />
        </View>
      </View>

      {dictate.error && (
        <Animated.Text entering={FadeIn} style={{ fontFamily: font.uiMedium, fontSize: 13, lineHeight: 18, color: "#ffb4a8", paddingHorizontal: 4 }}>
          {dictate.error}
        </Animated.Text>
      )}
      {dictate.alt && (
        <Animated.View entering={FadeIn.duration(200)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, backgroundColor: "rgba(75,63,209,0.3)" }}>
          <Text style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 13, lineHeight: 18, color: color.paper }}>{`Heard in ${dictate.alt.language ?? "another language"}.`}</Text>
          <Pressable
            onPress={() => {
              const alt = dictate.alt!;
              const i = notes.lastIndexOf(alt.spoken);
              onNotes(i >= 0 ? notes.slice(0, i) + alt.english + notes.slice(i + alt.spoken.length) : `${notes.trimEnd()} ${alt.english}`);
              dictate.clearAlt();
            }}
            accessibilityRole="button"
            style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: AI_LIME }}
          >
            <Text style={{ fontFamily: font.uiBold, fontSize: 12.5, color: "#1b1a3a" }}>Use the English</Text>
          </Pressable>
        </Animated.View>
      )}

      {kinds.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 2 }}>
          {kinds.map((k) => (
            <Animated.View key={k} entering={FadeIn.duration(200)} exiting={FadeOut.duration(140)} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.1)" }}>
              <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: colors[k].line === color.ink ? color.paper : colors[k].line }} />
              <Text style={{ fontFamily: font.uiMedium, fontSize: 12, color: color.onDark }}>{colors[k].name}</Text>
            </Animated.View>
          ))}
        </View>
      )}

      <View style={[paper, { padding: 14, gap: 12 }]}>
        <GroupLabel right={onCount ? <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: hue }}>{`${onCount} picked`}</Text> : undefined}>Or tap what&apos;s wrong</GroupLabel>
        {groups.map((g) => (
          <View key={g} style={{ gap: 6 }}>
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: g === "Snag AI" ? "#4b3fd1" : color.ink3 }}>{g}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {picks
                .filter((p) => p.group === g)
                .map((p) => (
                  <Choice key={p.key} compact label={p.label} on={p.on} by={p.by} hue={g === "Snag AI" ? "#4b3fd1" : hue} onPress={(v) => onToggle(p.key, v)} />
                ))}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function AiLine({ status, hasNotes, dictating }: { status: AiStatus; hasNotes: boolean; dictating: Dictation["state"] }) {
  const word =
    dictating === "recording" ? "Listening…" : dictating === "hearing" ? "Hearing you…" : status === "reading" ? "Snag AI is reading…" : status === "off" ? "Snag AI is off: the marks still work" : status === "error" ? "Snag AI missed that one" : hasNotes ? "Snag AI is following" : "Snag AI is listening";
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
      <AiMark size={16} color="#4b3fd1" node="#5d8f1d" thinking={status === "reading" || dictating === "hearing"} />
      <Text style={{ flexShrink: 1, fontFamily: font.uiMedium, fontSize: 12, color: color.ink3 }}>{word}</Text>
    </View>
  );
}

/* ── Dictation ─────────────────────────────────────────────── */

type Dictation = ReturnType<typeof useDictation>;

function useDictation(orgId: string | undefined, onHeard: (text: string) => void) {
  const recorder = useAudioRecorder(VOICE);
  const rec = useAudioRecorderState(recorder, 120);
  const [hearing, setHearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alt, setAlt] = useState<{ english: string; language: string | null; spoken: string } | null>(null);
  const starting = useRef(false);
  const heard = useRef(onHeard);
  useEffect(() => {
    heard.current = onHeard;
  });
  const level = rec.metering === undefined ? 0 : Math.max(0, Math.min(1, (rec.metering + 55) / 50));

  const start = async () => {
    setError(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return setError("Snaglist needs the microphone for that. Allow it in Android settings.");
    if (starting.current || recorder.isRecording) return;
    starting.current = true;
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      try {
        await recorder.prepareToRecordAsync();
      } catch {
        await recorder.stop().catch(() => undefined);
        await recorder.prepareToRecordAsync();
      }
      recorder.record();
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      setError("The microphone didn't start. Try again.");
    } finally {
      starting.current = false;
    }
  };
  const stop = async (keep: boolean) => {
    const ms = rec.durationMillis;
    await recorder.stop().catch(() => undefined);
    await setAudioModeAsync({ allowsRecording: false });
    if (!keep || !recorder.uri || !orgId) return;
    if (ms < 600) return setError("Hold on a little longer, then tap Done.");
    void Haptics.selectionAsync();
    setHearing(true);
    const h = await hearAi(orgId, recorder.uri);
    setHearing(false);
    if (!h.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return setError(h.error);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    heard.current(h.text);
    setAlt(h.english && h.english !== h.text ? { english: h.english, language: h.language, spoken: h.text } : null);
  };
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => {
    if (rec.isRecording && rec.durationMillis >= SPEAK_MS) void stopRef.current(true);
  }, [rec.isRecording, rec.durationMillis]);

  const state: "idle" | "recording" | "hearing" = rec.isRecording ? "recording" : hearing ? "hearing" : "idle";
  return { state, level, ms: rec.durationMillis, error, alt, start, stop, clearAlt: () => setAlt(null) };
}

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

function MicButton({ hue, d, onBefore }: { hue: string; d: Dictation; onBefore: () => void }) {
  const lvl = useSharedValue(0);
  useEffect(() => {
    lvl.set(withTiming(d.level, { duration: 120 }));
  }, [d.level, lvl]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.25 + lvl.get() * 0.5, transform: [{ scale: 1 + lvl.get() * 0.45 }] }));

  if (d.state === "hearing") {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: "#4b3fd1" }}>
        <Spinner size={14} />
        <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: color.paper }}>Hearing you</Text>
      </View>
    );
  }
  if (d.state === "recording") {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable onPress={() => void d.stop(false)} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={6} style={{ height: 44, paddingHorizontal: 12, borderRadius: 14, justifyContent: "center", backgroundColor: color.sand200 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink2 }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => void d.stop(true)} accessibilityRole="button" accessibilityLabel="Done speaking" style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingLeft: 6, paddingRight: 14, borderRadius: 22, backgroundColor: color.breach }}>
          <View style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
            <Animated.View style={[{ position: "absolute", width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.35)" }, ring]} />
            <Icon name="Mic" size={17} color={color.paper} />
          </View>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 12.5, color: color.paper }}>{mmss(d.ms)}</Text>
          <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: color.paper }}>Done</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => {
        onBefore();
        void d.start();
      }}
      accessibilityRole="button"
      accessibilityLabel="Say it instead of typing"
      style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: hue, backgroundImage: "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0) 60%)", boxShadow: `0px 8px 18px -6px ${hue}`, opacity: pressed ? 0.85 : 1 })}
    >
      <Icon name="Mic" size={20} color={color.paper} strokeWidth={1.9} />
    </Pressable>
  );
}
