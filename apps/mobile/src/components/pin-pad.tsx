import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming, ZoomIn } from "react-native-reanimated";
import { Icon, type IconName } from "@/components/ui";
import { PIN_LENGTH } from "@/lib/app-lock";
import * as Haptics from "@/lib/haptics";
import type { Kit } from "@/lib/kits";
import { color, font } from "@/lib/theme";

const LINE = "#324b42";
const KEY_H = 74;

/** One key: pressing it floods it with the person's kit colour from the middle. */
function Key({ label, icon, name, kit, disabled, onPress }: { label?: string; icon?: IconName; name: string; kit: Kit; disabled?: boolean; onPress: () => void }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  const flood = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ scale: reduced ? 1 : 0.55 + p.get() * 0.45 }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={() => {
        p.set(withSequence(withTiming(1, { duration: 70 }), withTiming(0, { duration: 340, easing: Easing.out(Easing.quad) })));
        void Haptics.selectionAsync();
      }}
      onPress={onPress}
      style={{ flex: 1, height: KEY_H, alignItems: "center", justifyContent: "center", borderRightWidth: 1, borderBottomWidth: 1, borderColor: LINE, opacity: disabled ? 0.35 : 1 }}
    >
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: kit.away }, flood]} />
      {icon ? <Icon name={icon} size={27} color={color.sand400} /> : <Text style={{ fontFamily: font.display, fontSize: 31, color: color.paper }}>{label}</Text>}
    </Pressable>
  );
}

/**
 * Our keypad: four square cells and a sharp grid of keys. `onPin` answers
 * whether it was right: the cells turn solid and pulse in turn, or shake and clear.
 */
export function PinPad({ kit, onPin, disabled, onFingerprint }: { kit: Kit; onPin: (pin: string) => boolean; disabled?: boolean; onFingerprint?: () => void }) {
  const reduced = useReducedMotion();
  const [pin, setPin] = useState("");
  const [state, setState] = useState<"typing" | "right" | "wrong">("typing");
  const typed = useRef("");
  const x = useSharedValue(0);
  const pulse = useSharedValue(0);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { scale: 1 + pulse.get() * 0.08 }] }));

  const put = (next: string) => {
    typed.current = next;
    setPin(next);
  };

  const press = (d: string) => {
    if (typed.current.length >= PIN_LENGTH) return;
    setState("typing");
    put(typed.current + d);
    if (typed.current.length < PIN_LENGTH) return;
    // A beat, so the last cell is seen filling.
    setTimeout(() => {
      if (onPin(typed.current)) {
        setState("right");
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        if (!reduced) pulse.set(withSequence(withTiming(1, { duration: 110 }), withTiming(0, { duration: 150 })));
        return;
      }
      setState("wrong");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      if (!reduced) x.set(withSequence(withTiming(-11, { duration: 50 }), withTiming(10, { duration: 70 }), withTiming(-7, { duration: 65 }), withTiming(5, { duration: 60 }), withDelay(0, withTiming(0, { duration: 60 }))));
      setTimeout(() => put(""), 330);
    }, 110);
  };

  return (
    <View style={{ alignSelf: "stretch", gap: 30 }}>
      <Animated.View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${pin.length} of ${PIN_LENGTH} digits`} style={[{ flexDirection: "row", justifyContent: "center", gap: 12 }, shake]}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View
            key={i}
            style={{ width: 50, height: 58, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: state === "wrong" ? "#e98b80" : i === pin.length || state === "right" ? color.sand400 : LINE, backgroundColor: state === "right" ? color.sand400 : color.forest950, borderRadius: 16 }}
          >
            {i < pin.length && <Animated.View entering={reduced ? undefined : ZoomIn.duration(130)} style={{ width: 16, height: 16, backgroundColor: state === "wrong" ? "#e98b80" : state === "right" ? color.forest900 : color.sand400, borderRadius: 5 }} />}
          </View>
        ))}
      </Animated.View>
      <View style={{ borderLeftWidth: 1, borderTopWidth: 1, borderColor: LINE }}>
        {["123", "456", "789"].map((row) => (
          <View key={row} style={{ flexDirection: "row" }}>
            {[...row].map((d) => (
              <Key key={d} label={d} name={d} kit={kit} disabled={disabled} onPress={() => press(d)} />
            ))}
          </View>
        ))}
        <View style={{ flexDirection: "row" }}>
          {onFingerprint ? <Key icon="Fingerprint" name="Use fingerprint or face" kit={kit} onPress={onFingerprint} /> : <View style={{ flex: 1, borderRightWidth: 1, borderBottomWidth: 1, borderColor: LINE }} />}
          <Key label="0" name="0" kit={kit} disabled={disabled} onPress={() => press("0")} />
          <Key icon="Backspace" name="Delete" kit={kit} disabled={disabled} onPress={() => typed.current.length < PIN_LENGTH && put(typed.current.slice(0, -1))} />
        </View>
      </View>
    </View>
  );
}
