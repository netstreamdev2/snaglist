import { closeLock, openWithPassword } from "@/lib/app-lock";
import * as Haptics from "@/lib/haptics";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, SlideInLeft, SlideInRight, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedLogo } from "@/brand/logo";
import { Button, Icon, T } from "@/components/ui";
import { KITS } from "@/lib/kits";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glassBackdrop } from "@/components/glass";

/** The kit bands that sweep in behind the logo: one per kit, alternating sides. */
const STRIPES = [KITS[1], KITS[2], KITS[3], KITS[4], KITS[5], KITS[6]];

function Field({ label, icon, onFocus, ...p }: React.ComponentProps<typeof TextInput> & { label: string; icon: "Mail" | "Key" }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 52, borderWidth: 1, borderColor: focus ? color.forest700 : color.sand300, backgroundColor: color.paper, borderRadius: 16, overflow: "hidden" }}>
        <View style={{ width: 44, alignItems: "center" }}>
          <Icon name={icon} size={19} color={focus ? color.forest700 : color.ink3} />
        </View>
        <TextInput
          {...p}
          onFocus={(e) => {
            setFocus(true);
            onFocus?.(e);
          }}
          onBlur={() => setFocus(false)}
          placeholderTextColor="#9aa39f"
          style={{ flex: 1, fontFamily: font.ui, fontSize: 16, color: color.ink, paddingRight: 12, paddingVertical: 12 }}
        />
      </View>
    </View>
  );
}

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  // Android draws edge to edge, so the keyboard no longer resizes the screen: lift the form into view ourselves.
  const reveal = () => setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 180);

  // On success the screen floods forest green, then the app takes over.
  const flood = useSharedValue(0);
  const floodStyle = useAnimatedStyle(() => ({ opacity: flood.get(), transform: [{ scale: 0.6 + flood.get() * 0.4 }] }));

  async function submit() {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your work email and password.");
      return;
    }
    setBusy(true);
    openWithPassword();
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (err) {
      closeLock();
      setBusy(false);
      console.warn("[snaglist] sign-in failed", { status: err.status, code: err.code, message: err.message });
      setError(err.message.toLowerCase().includes("invalid") ? "That email and password don't match." : "Couldn't sign in. Check your connection and try again.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    flood.set(withTiming(1, { duration: reduced ? 0 : 420, easing: Easing.out(Easing.cubic) }));
    // The session change swaps this screen for the app.
  }

  const stripeH = 14;
  return (
    <View style={{ flex: 1, ...glassBackdrop }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
          {/* Brand panel: forest, kit bands sweeping in, the logo drawing itself */}
          <View style={{ backgroundColor: color.forest900, paddingTop: insets.top + 28, paddingBottom: 30, overflow: "hidden" }}>
            {/* Kept to the top-right corner, clear of the headline */}
            <View style={{ position: "absolute", right: -70, top: insets.top - 34, width: width * 0.5, transform: [{ rotate: "-14deg" }], gap: 4, opacity: 0.95 }}>
              {STRIPES.map((k, i) => (
                <Animated.View
                  key={k!.name}
                  entering={(i % 2 ? SlideInRight : SlideInLeft).delay(120 + i * 70).duration(520).easing(Easing.out(Easing.cubic))}
                  style={{ height: stripeH, backgroundColor: k!.bg, marginLeft: (i % 3) * 18 }}
                />
              ))}
            </View>
            <View style={{ paddingHorizontal: 24 }}>
              <AnimatedLogo width={Math.min(220, width * 0.55)} color={color.paper} delay={250} />
              <Animated.View entering={FadeInDown.delay(900).duration(500)} style={{ marginTop: 34 }}>
                <Text style={{ fontFamily: font.display, fontSize: 38, lineHeight: 42, color: color.paper, letterSpacing: -0.8 }}>
                  Every snag,{"\n"}
                  <Text style={{ fontFamily: font.displayItalic, color: color.sand400 }}>signed off.</Text>
                </Text>
              </Animated.View>
              <Animated.View entering={FadeIn.delay(1200).duration(500)}>
                <Text style={{ fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: color.onDark2, marginTop: 10, maxWidth: 320 }}>
                  Support calls, field jobs and dev bugs for your whole team, in your pocket.
                </Text>
              </Animated.View>
            </View>
          </View>

          {/* The form */}
          <Animated.View entering={FadeInDown.delay(700).duration(500)} style={{ padding: 24, gap: 16, flex: 1 }}>
            <T v="title">Sign in</T>
            <Field label="Work email" icon="Mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" placeholder="name@company.com" returnKeyType="next" onFocus={reveal} autoCorrect={false} />
            <Field label="Password" icon="Key" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" placeholder="Your password" returnKeyType="go" onSubmitEditing={submit} onFocus={reveal} autoCapitalize="none" autoCorrect={false} />
            {error && (
              <Animated.View key={error} entering={FadeInDown.duration(250)} style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12 }}>
                <Text style={{ fontFamily: font.uiMedium, fontSize: 14, color: color.breach }}>{error}</Text>
              </Animated.View>
            )}
            <Button label={busy ? "Signing in…" : "Sign in"} icon="ArrowRight" onPress={submit} disabled={busy} />
            <T v="small" style={{ textAlign: "center", marginTop: 4 }}>
              Accounts are created by your company&apos;s Snaglist admin.
            </T>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Success flood */}
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width, height, backgroundColor: color.forest700 }, floodStyle]} />
    </View>
  );
}
