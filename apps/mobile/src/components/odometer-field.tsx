import * as Haptics from "@/lib/haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputInstance } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, SlideInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { color, font } from "@/lib/theme";
import { canReadPhotos, here, km, readOdometer, readOdometerAI, type Place, type Trip } from "@/lib/trips";
import { AiMark } from "./ai-mark";
import { Icon } from "./ui";
import { frostedPaper } from "@/components/glass";

/** One drum of the odometer. Leading zeros are dimmed, like an unused drum on a real dash. */
function Drum({ digit, dim }: { digit: string; dim: boolean }) {
  return (
    <View style={{ width: 30, height: 46, backgroundColor: color.forest950, alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 9 }}>
      <Animated.Text key={digit} entering={SlideInDown.duration(180)} style={{ fontFamily: font.monoMedium, fontSize: 24, color: dim ? color.forest700 : color.paper }}>
        {digit}
      </Animated.Text>
    </View>
  );
}

/** A line sweeping over the photo while Snag AI reads it (still under reduced motion). */
function Sweep({ height }: { height: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    y.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [reduced, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() * (height - 2) }] }));
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, height: 2, backgroundColor: color.sand400, borderRadius: 1 }, style]} />;
}

/** One of the ways on when Snag AI can't answer. */
function Way({ icon, title, onPress, strong }: { icon: React.ReactNode; title: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [{ flex: 1, minHeight: 64, padding: 10, gap: 6, justifyContent: "space-between", borderWidth: 1, borderColor: strong ? color.forest700 : color.sand300, backgroundColor: strong ? color.forest700 : color.paper, borderRadius: 16 }, pressed && { opacity: 0.85 }]}
    >
      {icon}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 12.5, lineHeight: 15, color: strong ? color.paper : color.ink }}>
        {title}
      </Text>
    </Pressable>
  );
}

type Phase = "idle" | "reading" | "read" | "failed" | "phone";

/**
 * An odometer reading: shown like a car's odometer (one rolling drum per
 * digit), typed on the number pad, or read from a photo of the dash by
 * Snag AI (which knows the odometer from the speedometer and trip meters).
 * The phone reads the photo too, at the same time, so if Snag AI can't
 * answer there are three ways on: try again, use the phone's reading, or
 * type it. You always see and confirm the number.
 */
export function OdometerField({
  label,
  value,
  onChange,
  above,
  hint,
  onPhoto,
  withLocation,
  onPlace,
  onReadBy,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** For an arrival: readings above this are likelier. */
  above?: number;
  hint?: { label: string; value: number };
  onPhoto?: (uri: string | null) => void;
  /** Photo + location trips: also record where and when the photo was taken. */
  withLocation?: boolean;
  onPlace?: (p: (Place & { at: string }) | null) => void;
  onReadBy?: (by: Trip["readBy"]) => void;
}) {
  const [where, setWhere] = useState<(Place & { at: string }) | null>(null);
  const input = useRef<TextInputInstance>(null);
  const shot = useRef<{ base64: string; mime: string } | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [aiKm, setAiKm] = useState<number | null>(null);
  const [onPhone, setOnPhone] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clean = value.replace(/[^\d.]/g, "");
  const [whole = "", dec = ""] = clean.split(".");
  const digits = whole.padStart(6, "0").slice(-7).split("");
  const firstReal = digits.findIndex((d) => d !== "0");

  function pick(v: number, by: Trip["readBy"]) {
    onChange(String(v));
    onReadBy?.(by);
  }

  async function askAI() {
    if (!shot.current) return;
    setPhase("reading");
    setError(null);
    const ai = await readOdometerAI(shot.current.base64, shot.current.mime);
    if (ai) {
      setAiKm(ai.km);
      setPhase("read");
      pick(ai.km, ai.provider);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      setPhase("failed");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  }

  async function scan() {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError("Camera access is off for Snaglist in Android settings.");
      return;
    }
    // A lighter photo uploads faster on mobile data; the odometer digits stay sharp.
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5, exif: false, base64: true });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    const takenAt = new Date().toISOString();
    setPhoto(asset.uri);
    onPhoto?.(asset.uri);
    setAiKm(null);
    setOnPhone(null);
    shot.current = asset.base64 ? { base64: asset.base64, mime: asset.mimeType ?? "image/jpeg" } : null;

    // Where it was taken (photo + location trips only), and the phone's own reading, alongside Snag AI.
    if (withLocation) {
      void here().then((spot) => {
        const w = spot ? { ...spot, at: takenAt } : null;
        setWhere(w);
        onPlace?.(w);
      });
    }
    void readOdometer(asset.uri, above).then(setOnPhone);
    if (shot.current) await askAI();
    else setPhase("failed");
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1.1, color: color.ink3, textTransform: "uppercase" }}>{label}</Text>

      {/* The drums: tap to type */}
      <Pressable onPress={() => input.current?.focus()} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? `${km(Number(clean))} km` : "empty"}. Tap to type`} style={{ flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start", padding: 6, backgroundColor: color.forest900, borderRadius: 7 }}>
        {digits.map((d, i) => (
          <Drum key={i} digit={d} dim={!value || firstReal === -1 || i < firstReal} />
        ))}
        {dec ? <Text style={{ fontFamily: font.monoMedium, fontSize: 16, color: color.sand400, marginLeft: 2 }}>.{dec.slice(0, 1)}</Text> : null}
        <Text style={{ fontFamily: font.monoMedium, fontSize: 13, color: color.sand400, marginLeft: 6, marginRight: 4 }}>km</Text>
      </Pressable>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => {
          setError(null);
          onChange(t.replace(",", ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 9));
          onReadBy?.("person");
        }}
        keyboardType="decimal-pad"
        maxLength={9}
        placeholder="Type the reading"
        placeholderTextColor="#9aa39f"
        style={{ height: 46, borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.86)", paddingHorizontal: 12, fontFamily: font.monoMedium, fontSize: 17, color: color.ink, borderRadius: 12 }}
      />

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Pressable onPress={scan} disabled={phase === "reading"} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 14, backgroundColor: color.forest700, borderRadius: 12 }, pressed && { opacity: 0.85 }, phase === "reading" && { opacity: 0.7 }]}>
          <Icon name="Camera" size={18} color={color.paper} />
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.paper }}>{photo ? "Take it again" : withLocation ? "Photograph odometer" : "Scan odometer"}</Text>
        </Pressable>
        {hint && !value && (
          <Pressable onPress={() => pick(hint.value, "person")} style={({ pressed }) => [{ height: 44, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, ...frostedPaper, borderRadius: 12 }, pressed && { backgroundColor: color.sand100 }]}>
            <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.ink }}>
              {hint.label} <Text style={{ fontFamily: font.monoMedium }}>{km(hint.value)}</Text>
            </Text>
          </Pressable>
        )}
      </View>

      {photo && (
        <Animated.View entering={FadeInDown.duration(240)} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "stretch" }}>
            <View style={{ width: 96, height: 72, backgroundColor: color.sand300, overflow: "hidden", borderRadius: 16 }}>
              <Image source={{ uri: photo }} style={{ width: 96, height: 72 }} contentFit="cover" />
              {phase === "reading" && <Sweep height={72} />}
            </View>

            {/* What Snag AI made of it */}
            <View style={{ flex: 1, justifyContent: "center", gap: 4 }}>
              {phase === "reading" ? (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <AiMark size={18} color={color.forest700} thinking />
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.ink }}>Snag AI is reading it…</Text>
                  </View>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>Finding the odometer, not the speedometer or trip meter.</Text>
                </>
              ) : phase === "read" && aiKm !== null ? (
                <Animated.View entering={FadeIn.duration(220)} style={{ gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <AiMark size={18} color={color.forest700} />
                    <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.forest700 }}>READ BY SNAG AI</Text>
                  </View>
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 20, color: color.ink }}>{km(aiKm)} km</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>Check it matches your dash.</Text>
                </Animated.View>
              ) : phase === "failed" || phase === "phone" ? (
                <Animated.View entering={FadeIn.duration(220)} style={{ gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <AiMark size={18} color={color.risk} />
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.ink }}>Snag AI couldn&apos;t read it</Text>
                  </View>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>No signal, or the photo was unclear. Pick another way:</Text>
                </Animated.View>
              ) : null}
            </View>
          </View>

          {withLocation && phase !== "reading" && (
            <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: where ? color.forest700 : color.risk }}>
              {where ? `${where.name ?? `${where.lat.toFixed(4)}, ${where.lng.toFixed(4)}`} · ${new Date(where.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Location not recorded (turned off?)"}
            </Text>
          )}

          {/* The way on when Snag AI can't answer */}
          {(phase === "failed" || phase === "phone") && (
            <Animated.View entering={FadeInDown.duration(220)} style={{ flexDirection: "row", gap: 6 }}>
              <Way icon={<AiMark size={20} color={color.paper} />} title="Try Snag AI again" onPress={() => void askAI()} strong />
              {canReadPhotos && <Way icon={<Icon name="Eye" size={20} color={color.forest700} />} title="Read it on this phone" onPress={() => setPhase("phone")} />}
              <Way icon={<Icon name="Key" size={20} color={color.forest700} />} title="Type it in" onPress={() => input.current?.focus()} />
            </Animated.View>
          )}

          {/* The phone's own reading: numbers it found, to pick from */}
          {phase === "phone" && (
            <Animated.View entering={FadeInDown.duration(220)} style={{ gap: 6 }}>
              <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                {onPhone === null ? "Reading on the phone…" : onPhone.length ? "Numbers the phone found. Tap the odometer (not the speed or trip):" : "The phone couldn't find a number either. Type it in."}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {onPhone === null && <ActivityIndicator size="small" color={color.forest700} />}
                {(onPhone ?? []).map((v) => {
                  const on = Number(clean) === v;
                  return (
                    <Animated.View key={v} entering={FadeIn.duration(200)}>
                      <Pressable onPress={() => pick(v, "device")} style={{ height: 38, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest700 : color.paper, borderRadius: 12 }}>
                        <Text style={{ fontFamily: font.monoMedium, fontSize: 14, color: on ? color.paper : color.ink }}>{km(v)}</Text>
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>
            </Animated.View>
          )}
        </Animated.View>
      )}
      {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
    </View>
  );
}
