import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedLogo } from "@/brand/logo";
import { Button, Icon, T } from "@/components/ui";
import * as Haptics from "@/lib/haptics";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glassBackdrop } from "@/components/glass";

const input = { minHeight: 52, borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.86)", paddingHorizontal: 14, fontFamily: font.ui, fontSize: 16, color: color.ink, borderRadius: 16 } as const;

/** First sign-in: choose your own password before anything else opens (an admin made the account). */
export default function NewPassword() {
  const insets = useSafeAreaInsets();
  const { viewer, refreshViewer, signOut } = useAuth();
  const askName = Boolean(viewer?.needsName);
  const [name, setName] = useState("");
  const cleanName = name.replace(/\s+/g, " ").trim();
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rules = [
    { ok: pw.length >= 10, label: "At least 10 characters" },
    { ok: /[a-z]/i.test(pw) && /\d/.test(pw), label: "Letters and a number" },
    { ok: pw.length > 0 && pw === again, label: "Both match" },
  ];
  const ready = rules.every((r) => r.ok) && (!askName || cleanName.length >= 2);

  async function save() {
    if (!ready || busy || !viewer) return;
    setBusy(true);
    setError(null);
    // The name first: once the password changes, the app opens.
    if (askName) {
      const { data, error: nameErr } = await supabase.from("profiles").update({ full_name: cleanName }).eq("id", viewer.id).select("id");
      if (nameErr || !data?.length) {
        setBusy(false);
        setError("Your name didn't save. Check your connection and try again.");
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }
    }
    const { error: err } = await supabase.auth.updateUser({ password: pw });
    if (err) {
      setBusy(false);
      setError(err.code === "same_password" ? "That's the starter password. Choose a different one." : err.code === "reauthentication_needed" ? "Sign out and in again, then choose it." : err.code === "weak_password" ? "That one is too easy to guess. Try another." : "That didn't save. Check your connection and try again.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // Anyone else who used the starter password is signed out.
    await supabase.auth.signOut({ scope: "others" });
    // The app opens once the database says the password has changed.
    await refreshViewer();
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, ...glassBackdrop }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 36, paddingBottom: insets.bottom + 24, paddingHorizontal: 24, gap: 16 }}>
        <AnimatedLogo width={150} color={color.forest700} delay={100} />
        <Animated.View entering={FadeInDown.delay(150).duration(420)} style={{ marginTop: 20, gap: 8 }}>
          <Text style={{ fontFamily: font.display, fontSize: 36, lineHeight: 41, color: color.ink, letterSpacing: -0.7 }}>
            Choose your <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>password.</Text>
          </Text>
          <T v="small">Your account came with a starter password. Pick one only you know, then you&apos;re in.</T>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(260).duration(420)} style={{ gap: 14 }}>
          {askName && <TextInput value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" textContentType="name" maxLength={80} placeholder="Your name and surname" accessibilityLabel="Your name and surname" placeholderTextColor="#9aa39f" style={input} />}
          <TextInput value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword" maxLength={72} placeholder="New password" accessibilityLabel="New password" placeholderTextColor="#9aa39f" style={input} />
          <TextInput value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword" maxLength={72} placeholder="Type it again" accessibilityLabel="Type the new password again" placeholderTextColor="#9aa39f" returnKeyType="go" onSubmitEditing={save} style={input} />
          <View style={{ gap: 7 }}>
            {rules.map((r) => (
              <View key={r.label} style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
                <View style={{ width: 17, height: 17, borderWidth: 1, borderColor: r.ok ? color.forest700 : color.sand400, backgroundColor: r.ok ? color.forest700 : "transparent", alignItems: "center", justifyContent: "center", borderRadius: 5 }}>{r.ok && <Icon name="Check" size={12} color={color.paper} />}</View>
                <Text style={{ fontFamily: font.ui, fontSize: 14, color: r.ok ? color.forest700 : color.ink3 }}>{r.label}</Text>
              </View>
            ))}
          </View>
          {error && (
            <View style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12 }}>
              <Text style={{ fontFamily: font.uiMedium, fontSize: 14, color: color.breach }}>{error}</Text>
            </View>
          )}
          <Button label={busy ? "Saving…" : "Save and continue"} icon="ArrowRight" onPress={save} disabled={!ready || busy} />
          <Button label="Sign out" tone="ghost" icon="Logout" onPress={signOut} />
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
