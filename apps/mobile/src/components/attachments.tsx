import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import * as Haptics from "@/lib/haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, ZoomIn } from "react-native-reanimated";
import type { LocalFile } from "@/lib/data";
import { color, font } from "@/lib/theme";
import { Icon } from "./ui";
import { frostedPaper } from "@/components/glass";

const MAX_VOICE_MS = 3 * 60 * 1000;
const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/* ── Photos ─────────────────────────────────────────────────── */

/** Take a photo or pick from the gallery; returns the files to add (or none). */
async function pickPhotos(from: "camera" | "gallery"): Promise<{ files: LocalFile[]; error?: string }> {
  const perm = from === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { files: [], error: from === "camera" ? "Camera access is off for Snaglist in Android settings." : "Photo access is off for Snaglist in Android settings." };
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7, exif: false, allowsMultipleSelection: from === "gallery", selectionLimit: 6 };
  const res = from === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled) return { files: [] };
  return { files: res.assets.map((a) => ({ uri: a.uri, kind: "photo" as const, mime: a.mimeType ?? "image/jpeg" })) };
}

/** Square photo thumbnails with camera and gallery buttons; tap the corner to take one off. */
export function PhotoTray({ photos, onChange, onError }: { photos: LocalFile[]; onChange: (p: LocalFile[]) => void; onError: (e: string) => void }) {
  const add = async (from: "camera" | "gallery") => {
    const r = await pickPhotos(from);
    if (r.error) onError(r.error);
    if (r.files.length) {
      void Haptics.selectionAsync();
      onChange([...photos, ...r.files].slice(0, 8));
    }
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      <Pressable onPress={() => add("camera")} accessibilityLabel="Take a photo" style={({ pressed }) => [{ width: 86, height: 86, borderRadius: 20, backgroundColor: color.forest700, backgroundImage: "radial-gradient(circle at 30% 25%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 60%)", alignItems: "center", justifyContent: "center", gap: 4 }, pressed && { opacity: 0.85 }]}>
        <Icon name="Camera" size={24} color={color.paper} />
        <Text style={{ fontFamily: font.monoMedium, fontSize: 9, letterSpacing: 0.8, color: color.paper }}>CAMERA</Text>
      </Pressable>
      <Pressable onPress={() => add("gallery")} accessibilityLabel="Choose photos" style={({ pressed }) => [{ width: 86, height: 86, borderRadius: 20, borderWidth: 1, ...frostedPaper, alignItems: "center", justifyContent: "center", gap: 4 }, pressed && { backgroundColor: color.sand100 }]}>
        <Icon name="Plus" size={22} color={color.forest700} />
        <Text style={{ fontFamily: font.monoMedium, fontSize: 9, letterSpacing: 0.8, color: color.forest700 }}>GALLERY</Text>
      </Pressable>
      {photos.map((p, i) => (
        <Animated.View key={p.uri} entering={ZoomIn.duration(220)} style={{ width: 86, height: 86 }}>
          <Image source={{ uri: p.uri }} style={{ width: 86, height: 86, borderRadius: 20 }} contentFit="cover" />
          <Pressable onPress={() => onChange(photos.filter((_, j) => j !== i))} accessibilityLabel="Remove photo" hitSlop={6} style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(10,33,28,0.85)", alignItems: "center", justifyContent: "center" }}>
            <Icon name="Close" size={13} color={color.paper} />
          </Pressable>
        </Animated.View>
      ))}
    </ScrollView>
  );
}

/* ── Voice ──────────────────────────────────────────────────── */

/** Level bars that move while recording (decorative; the timer carries the meaning). */
function Bars({ active }: { active: boolean }) {
  const reduced = useReducedMotion();
  return (
    <View aria-hidden style={{ flexDirection: "row", alignItems: "center", gap: 3, height: 26 }}>
      {Array.from({ length: 14 }, (_, i) => (
        <Bar key={i} i={i} active={active && !reduced} />
      ))}
    </View>
  );
}
function Bar({ i, active }: { i: number; active: boolean }) {
  const h = useSharedValue(0.3);
  useEffect(() => {
    if (!active) {
      cancelAnimation(h);
      h.set(withTiming(0.3, { duration: 200 }));
      return;
    }
    const peak = 0.45 + ((i * 37) % 55) / 100;
    h.set(withDelay((i % 5) * 70, withRepeat(withSequence(withTiming(peak, { duration: 260 + (i % 3) * 60, easing: Easing.inOut(Easing.quad) }), withTiming(0.25, { duration: 260, easing: Easing.inOut(Easing.quad) })), -1, true)));
  }, [active, h, i]);
  const style = useAnimatedStyle(() => ({ height: 26 * h.get() }));
  return <Animated.View style={[{ width: 3, borderRadius: 2, backgroundColor: color.breach }, style]} />;
}

/** Tap to record, tap to stop. Hands back the finished note. */
export function VoiceRecorder({ onDone, onError }: { onDone: (f: LocalFile) => void; onError: (e: string) => void }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const recording = state.isRecording;

  async function start() {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      onError("Microphone access is off for Snaglist in Android settings.");
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }
  async function stop() {
    const ms = state.durationMillis;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (recorder.uri && ms > 600) onDone({ uri: recorder.uri, kind: "voice", durationMs: ms, mime: "audio/mp4" });
  }
  // Stop at the limit.
  useEffect(() => {
    if (recording && state.durationMillis >= MAX_VOICE_MS) void stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, state.durationMillis]);

  return (
    <Pressable
      onPress={recording ? stop : start}
      accessibilityRole="button"
      accessibilityLabel={recording ? "Stop recording" : "Record a voice note"}
      style={({ pressed }) => [{ minHeight: 56, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: recording ? color.breach : color.sand300, backgroundColor: recording ? "#fbe9e6" : color.paper }, pressed && { opacity: 0.9 }]}
    >
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: recording ? color.breach : color.forest700, alignItems: "center", justifyContent: "center" }}>
        <Icon name={recording ? "Stop" : "Mic"} size={18} color={color.paper} />
      </View>
      {recording ? (
        <>
          <Bars active />
          <Text style={{ flex: 1, textAlign: "right", fontFamily: font.monoMedium, fontSize: 15, color: color.breach }}>{mmss(state.durationMillis)}</Text>
        </>
      ) : (
        <Text style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 14.5, color: color.ink }}>
          Record a voice note
        </Text>
      )}
    </Pressable>
  );
}

/** A voice note: play or pause, a progress line, and its length. */
export function VoiceNote({ uri, durationMs, onRemove, label }: { uri: string; durationMs: number | null; onRemove?: () => void; label?: string }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const total = (status.duration || (durationMs ?? 0) / 1000) * 1000;
  const at = status.currentTime * 1000;
  const progress = total > 0 ? Math.min(1, at / total) : 0;
  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      void player.seekTo(0);
    }
  }, [status.didJustFinish, player]);
  return (
    <Animated.View entering={FadeIn.duration(220)} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, ...frostedPaper }}>
      <Pressable
        onPress={() => (status.playing ? player.pause() : player.play())}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? "Pause voice note" : "Play voice note"}
        style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color.forest700, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name={status.playing ? "Pause" : "Play"} size={17} color={color.paper} />
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        {label ? <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: color.ink2 }}>{label}</Text> : null}
        <View style={{ height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: color.sand200 }}>
          <View style={{ height: 4, borderRadius: 2, width: `${Math.round(progress * 100)}%`, backgroundColor: color.forest700 }} />
        </View>
      </View>
      <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: color.ink2 }}>{mmss(status.playing || at > 0 ? at : total)}</Text>
      {onRemove && (
        <Pressable onPress={onRemove} accessibilityLabel="Remove voice note" hitSlop={8}>
          <Icon name="Close" size={16} color={color.ink3} />
        </Pressable>
      )}
    </Animated.View>
  );
}
