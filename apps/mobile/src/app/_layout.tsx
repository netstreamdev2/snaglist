import { Fraunces_400Regular, Fraunces_400Regular_Italic, Fraunces_500Medium } from "@expo-google-fonts/fraunces";
import { HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold, HankenGrotesk_700Bold, HankenGrotesk_800ExtraBold } from "@expo-google-fonts/hanken-grotesk";
import { MartianMono_400Regular, MartianMono_500Medium } from "@expo-google-fonts/martian-mono";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReducedMotionConfig, ReduceMotion } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppLock } from "@/components/app-lock";
import { NoticeBannerHost } from "@/components/notice-banner";
import { useAvatarsLive } from "@/lib/avatars";
import { ensureChannel } from "@/lib/notifications";
import { AuthProvider, useAuth } from "@/lib/session";
import { color } from "@/lib/theme";
import { useUserPrefs } from "@/lib/user-prefs";
import { glassBackdrop } from "@/components/glass";

SplashScreen.preventAutoHideAsync();

function Root() {
  const { session, viewer } = useAuth();
  // Settings → Motion: "Always reduce" reduces every animation in the app; otherwise follow Android.
  const prefs = useUserPrefs(viewer?.id);
  // Who has a profile photo (shown in their kit frame on every Square).
  useAvatarsLive(viewer?.id);
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_400Regular,
    Fraunces_400Regular_Italic,
    Fraunces_500Medium,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
    HankenGrotesk_800ExtraBold,
    MartianMono_400Regular,
    MartianMono_500Medium,
  });
  const ready = (fontsLoaded || Boolean(fontError)) && session !== undefined;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  useEffect(() => {
    void ensureChannel();
  }, []);

  if (!ready) return null;
  return (
    <View style={{ flex: 1, ...glassBackdrop }}>
      <ReducedMotionConfig mode={prefs.motion === "reduced" ? ReduceMotion.Always : ReduceMotion.System} />
      {/* Light icons over the forest sign-in panel, dark ones on sand inside the app */}
      <StatusBar style={session ? "dark" : "light"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.sand200 }, animation: "fade" }}>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(session) && Boolean(viewer?.mustChangePassword)}>
          <Stack.Screen name="new-password" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(session) && !viewer?.mustChangePassword}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="new-ticket" options={{ animation: "slide_from_bottom", presentation: "modal" }} />
          <Stack.Screen name="ticket/[id]" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="sign-off" options={{ animation: "slide_from_bottom" }} />
          <Stack.Screen name="chat/[id]" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="people" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="support" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="activity" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="alerts" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="trips" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="notifications" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="settings" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="trip" options={{ animation: "slide_from_bottom" }} />
          <Stack.Screen name="trip-route" options={{ animation: "slide_from_right" }} />
          {/* Every signed-in screen goes here, or the router can fall back to it when signed out. */}
          <Stack.Screen name="clients" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="client/[id]" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="pipeline" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="diary" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="notes" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="operations" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="ai" options={{ animation: "slide_from_bottom", presentation: "modal" }} />
        </Stack.Protected>
      </Stack>
      <NoticeBannerHost />
      <AppLock />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <Root />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
