import { useEffect, useState } from "react";
import { AppState, Modal, Pressable, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedLogo } from "@/brand/logo";
import { PinPad } from "@/components/pin-pad";
import { Button, Icon } from "@/components/ui";
import { MAX_MISSES, phoneCanCheck, unlock, unlockOnReturn, unlockWithPin, useLock, useLocked } from "@/lib/app-lock";
import { kitFor } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";

/** A lock in a square frame; a second frame opens out from it while it waits. */
function LockMark() {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (!reduced) p.set(withRepeat(withSequence(withTiming(1, { duration: 1500, easing: Easing.out(Easing.cubic) }), withTiming(0, { duration: 0 })), -1));
  }, [reduced, p]);
  const ring = useAnimatedStyle(() => ({ opacity: reduced ? 0 : 0.7 * (1 - p.get()), transform: [{ scale: 1 + p.get() * 0.55 }] }));
  return (
    <View style={{ width: 92, height: 92, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[{ position: "absolute", width: 92, height: 92, borderWidth: 1.5, borderColor: color.sand400, borderRadius: 16 }, ring]} />
      <View style={{ width: 92, height: 92, borderWidth: 1.5, borderColor: color.sand400, alignItems: "center", justifyContent: "center", backgroundColor: color.forest900, borderRadius: 16 }}>
        <Icon name="Lock" size={38} color={color.paper} />
      </View>
    </View>
  );
}

function LockScreen() {
  const insets = useSafeAreaInsets();
  const { session, viewer, signOut } = useAuth();
  const lock = useLock();
  const hasPin = lock.pin !== null;
  const out = lock.misses >= MAX_MISSES;
  const [note, setNote] = useState<string | null>(null);

  // Ask straight away, and again when they come back to a locked app.
  useEffect(() => {
    void phoneCanCheck().then((ok) => {
      if (!ok && !hasPin) setNote("This phone has no screen lock. Set a PIN or fingerprint in its settings, or use your password each time.");
    });
    if (AppState.currentState === "active") void unlock();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") unlockOnReturn();
    });
    return () => sub.remove();
  }, [hasPin]);

  const byPassword = async () => {
    await signOut();
    setNote("If you're still here, check your signal: signing in again needs it.");
  };
  const greeting = (
    <Text style={{ fontFamily: font.display, fontSize: 32, lineHeight: 38, color: color.paper, textAlign: "center" }}>
      {viewer ? "Welcome back, " : "Welcome "}
      <Text style={{ fontFamily: font.displayItalic, color: color.sand400 }}>{viewer ? `${viewer.firstName}.` : "back."}</Text>
    </Text>
  );

  if (hasPin) {
    const misses = out ? "Too many tries. Use your password to get back in." : lock.misses ? `Not quite. ${MAX_MISSES - lock.misses} ${MAX_MISSES - lock.misses === 1 ? "try" : "tries"} left.` : "Enter your PIN.";
    return (
      <View style={{ flex: 1, backgroundColor: color.forest900, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 18, paddingHorizontal: 24, alignItems: "center", justifyContent: "space-between" }}>
        <AnimatedLogo width={132} color={color.paper} delay={80} />
        <View style={{ gap: 8 }}>
          {greeting}
          <Text accessibilityLiveRegion="polite" style={{ fontFamily: font.ui, fontSize: 14.5, textAlign: "center", color: lock.misses ? color.sand400 : color.onDark2 }}>
            {note ?? misses}
          </Text>
        </View>
        <PinPad kit={kitFor(session?.user.id ?? "")} onPin={unlockWithPin} disabled={out} onFingerprint={lock.biometrics ? () => void unlock() : undefined} />
        <Pressable onPress={() => void byPassword()} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: 16, justifyContent: "center" }, pressed && { opacity: 0.7 }]}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.onDark }}>Forgot it? Use my password</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.forest900, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 28, paddingHorizontal: 28, alignItems: "center", justifyContent: "space-between" }}>
      <AnimatedLogo width={150} color={color.paper} delay={80} />
      <View style={{ alignItems: "center", gap: 26 }}>
        <LockMark />
        {greeting}
      </View>
      <View style={{ alignSelf: "stretch", gap: 10 }}>
        {note && <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.onDark2, textAlign: "center" }}>{note}</Text>}
        <Button label="Unlock" icon="Lock" onPress={() => void unlock()} />
        <Button
          label="Use my password instead"
          tone="ghost"
          onPress={() => void byPassword()}
        />
      </View>
    </View>
  );
}

/** Sits above everything, open sheets included (a Modal opens over them). */
export function AppLock() {
  const { session } = useAuth();
  const locked = useLocked();
  if (!session || !locked) return null;
  return (
    <>
      <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 200, elevation: 20, backgroundColor: color.forest900 }} />
      <Modal visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
        <LockScreen />
      </Modal>
    </>
  );
}
