import Constants from "expo-constants";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Logo } from "@/brand/logo";
import { Avatar, Button, Card, Icon, T, Tag, type IconName } from "@/components/ui";
import { loadSupport } from "@/lib/data";
import { kitFor, KITS, type Kit } from "@/lib/kits";
import { askPermission, notify, permission, type Permission } from "@/lib/notifications";
import { useAuth } from "@/lib/session";
import { drivesForWork } from "@/lib/trips";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";

/** A row that opens a screen: a kit block with an icon, the label, a line under it, and a chevron. */
function Row({ icon, kit, label, sub, href, badge }: { icon: IconName; kit: Kit; label: string; sub: string; href: Href; badge?: { text: string; kit?: Kit } }) {
  return (
    <Pressable onPress={() => router.push(href)} style={({ pressed }) => [{ flexDirection: "row", minHeight: 62, backgroundColor: color.paper, borderWidth: 1, borderColor: color.sand300 }, pressed && { backgroundColor: color.sand50 }]}>
      <View style={{ width: 52, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={21} color={kit.fg} />
      </View>
      <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center" }}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{label}</Text>
        <Text numberOfLines={1} style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3, marginTop: 1 }}>
          {sub}
        </Text>
      </View>
      {badge && (
        <View style={{ justifyContent: "center" }}>
          <Tag label={badge.text} kit={badge.kit} />
        </View>
      )}
      <View style={{ justifyContent: "center", paddingHorizontal: 10 }}>
        <Icon name="ChevronRight" size={18} color={color.ink3} />
      </View>
    </Pressable>
  );
}

/** You: your kit, your workspace's admin duties, notifications, settings and signing out. */
export default function Me() {
  const insets = useSafeAreaInsets();
  const { viewer, signOut } = useAuth();
  const [perm, setPerm] = useState<Permission | null>(null);
  const [support, setSupport] = useState<"live" | "asking" | "locked" | null>(null);
  const orgId = viewer?.workspace?.id;
  const isAdmin = viewer?.role === "admin";

  useEffect(() => {
    void permission().then(setPerm);
  }, []);

  useEffect(() => {
    if (!orgId || !isAdmin) return;
    let live = true;
    const read = () => loadSupport(orgId).then((s) => live && setSupport(s.live ? "live" : s.request ? "asking" : "locked"));
    void read();
    const ch = supabase
      .channel(`me-support:${orgId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "support_grants", filter: `org_id=eq.${orgId}` }, () => void read())
      .on("postgres_changes", { event: "*", schema: "public", table: "support_requests", filter: `org_id=eq.${orgId}` }, () => void read())
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [orgId, isAdmin]);

  if (!viewer) return null;
  const kit = kitFor(viewer.id);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.sand200 }} contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 14, paddingBottom: 40 }}>
      {/* Your kit */}
      <Animated.View entering={FadeInDown.duration(420)} style={{ backgroundColor: kit.bg, padding: 18, flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Avatar name={viewer.name} kit={{ ...kit, bg: kit.away }} size={58} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: font.uiBlack, fontSize: 21, letterSpacing: 0.3, textTransform: "uppercase", color: kit.fg }}>
            {viewer.name}
          </Text>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, letterSpacing: 0.9, textTransform: "uppercase", color: kit.sub, marginTop: 3 }}>
            {[viewer.title, isAdmin ? "Admin" : "User"].filter(Boolean).join(" · ")}
          </Text>
          <Text style={{ fontFamily: font.ui, fontSize: 13, color: kit.sub, marginTop: 6 }}>{viewer.workspace?.name ?? "No workspace"}</Text>
        </View>
      </Animated.View>

      {/* Workspace */}
      {viewer.workspace && (
        <Animated.View entering={FadeInDown.delay(80).duration(420)} style={{ gap: 6 }}>
          <T v="label">{isAdmin ? "Workspace · admin" : "Workspace"}</T>
          {drivesForWork(viewer) && <Row icon="Navigate" kit={KITS[4]!} label="My trips" sub="Kilometres by odometer: start, arrive, scan" href="/trips" />}
          <Row icon="People" kit={KITS[0]!} label="People" sub="Everyone, and Management & Admins" href="/people" />
          {isAdmin && (
            <>
              <Row
                icon="Shield"
                kit={KITS[2]!}
                label="Support access"
                sub={support === "live" ? "Snaglist support can see inside now" : support === "asking" ? "Snaglist support is asking to look inside" : "Locked: only you and the other admins can open it"}
                href="/support"
                badge={support === "live" ? { text: "Open", kit: KITS[2] } : support === "asking" ? { text: "Asking", kit: KITS[5] } : undefined}
              />
              <Row icon="Eye" kit={KITS[6]!} label="Activity log" sub="Every change to people, roles and access" href="/activity" />
            </>
          )}
        </Animated.View>
      )}

      {/* Notifications */}
      <Animated.View entering={FadeInDown.delay(160).duration(420)} style={{ gap: 6 }}>
        <T v="label">Notifications</T>
        <Card style={{ padding: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name="Bell" size={20} color={perm === "granted" ? color.forest700 : color.ink3} />
            <T v="strong" style={{ flex: 1 }}>
              {perm === "granted" ? "On for this phone" : perm === "denied" ? "Blocked in Android settings" : "Not switched on yet"}
            </T>
            <Tag label={perm ?? "…"} kit={perm === "granted" ? KITS[0] : undefined} />
          </View>
          {perm !== "granted" && <Button label="Turn on notifications" icon="Bell" onPress={async () => setPerm(await askPermission())} />}
          <Button label="Send a test notification" tone="ghost" icon="Check" onPress={() => notify("Snaglist is set up", `Hi ${viewer.firstName}, this is how alerts will look on this phone.`, { kind: "test", url: "/me" })} />
          <T v="small">You&apos;re told when a ticket is given to you{isAdmin ? ", when anyone logs a ticket, and when Snaglist support asks for access" : ""}.</T>
        </Card>
      </Animated.View>

      {/* Settings */}
      <Animated.View entering={FadeInDown.delay(240).duration(420)} style={{ gap: 6 }}>
        <T v="label">Settings</T>
        <Card style={{ paddingHorizontal: 16 }}>
          <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.sand300, gap: 2 }}>
            <T v="strong">Motion</T>
            <T v="small">Follows Android&apos;s &ldquo;Remove animations&rdquo; setting: with it on, everything appears without moving.</T>
          </View>
          <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.sand300, gap: 2 }}>
            <T v="strong">Account</T>
            <T v="small">{viewer.email} · your admins manage your role and title.</T>
          </View>
          <View style={{ paddingVertical: 12, gap: 2 }}>
            <T v="strong">Version</T>
            <T v="small">Snaglist {Constants.expoConfig?.version ?? "0.1.0"} · development build</T>
          </View>
        </Card>
        <Button label="Sign out" tone="danger" icon="Logout" onPress={signOut} />
      </Animated.View>

      <View style={{ alignItems: "center", marginTop: 18, opacity: 0.5 }}>
        <Logo width={110} color={color.forest700} />
      </View>
    </ScrollView>
  );
}
