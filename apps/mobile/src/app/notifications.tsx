import { goBack } from "@/lib/nav";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NotifySettings } from "@/components/notify-settings";
import { Button, Card, Icon, ScreenHeader, T, Tag } from "@/components/ui";
import { KITS } from "@/lib/kits";
import { askPermission, notify, permission, type Permission } from "@/lib/notifications";
import { registerPush } from "@/lib/push";
import { useAuth } from "@/lib/session";
import { color } from "@/lib/theme";
import { glassBackdrop } from "@/components/glass";

/** Notifications: whether this phone may show them, and which ones you want (saved to your account). */
export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const isAdmin = viewer?.role === "admin";
  const [perm, setPerm] = useState<Permission | null>(null);

  useEffect(() => {
    void permission().then(setPerm);
  }, []);

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Me" title="Notifications" onBack={() => goBack()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 32 }}>
        <Animated.View entering={FadeInDown.duration(320)}>
          <Card style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon name="Bell" size={20} color={perm === "granted" ? color.forest700 : color.ink3} />
              <T v="strong" style={{ flex: 1 }}>
                {perm === "granted" ? "On for this phone" : perm === "denied" ? "Blocked in Android settings" : "Not switched on yet"}
              </T>
              <Tag label={perm ?? "…"} kit={perm === "granted" ? KITS[0] : undefined} />
            </View>
            {perm !== "granted" && <Button label="Turn on notifications" icon="Bell" onPress={async () => {
                  setPerm(await askPermission());
                  void registerPush(false);
                }} />}
            <Button label="Send a test notification" tone="ghost" icon="Check" onPress={() => notify("Snaglist is set up", `Hi ${viewer?.firstName ?? "there"}, this is how alerts will look on this phone.`, { kind: "test", url: "/notifications" })} />
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(320)}>
          <Card style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
            <NotifySettings me={viewer?.id} isAdmin={isAdmin} />
          </Card>
        </Animated.View>

        <T v="small">Saved to your account, so the console follows the same choices. Alerts arrive even when Snaglist is closed.</T>
      </ScrollView>
    </View>
  );
}
