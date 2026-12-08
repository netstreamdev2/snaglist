import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Logo } from "@/brand/logo";
import { Square } from "@/components/person-select";
import { Avatar, Button, Icon, T, Tag, type IconName } from "@/components/ui";
import { useAvatar } from "@/lib/avatars";
import { loadSupport } from "@/lib/data";
import { kitFor, KITS, type Kit } from "@/lib/kits";
import { permission, type Permission } from "@/lib/notifications";
import { kindsOn, useNotifyPrefs } from "@/lib/notify-prefs";
import { ROLE_LABEL, useAuth } from "@/lib/session";
import { drivesForWork } from "@/lib/trips";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glass, useTabBarSpace } from "@/components/glass";
import { useModules } from "@/lib/workspace-modules";

/** A row that opens a screen, on glass: a rounded kit tile with an icon, the label, a line under it, and a chevron. */
function Row({ icon, kit, label, sub, href, badge }: { icon: IconName; kit: Kit; label: string; sub: string; href: Href; badge?: { text: string; kit?: Kit } }) {
  return (
    <Pressable onPress={() => router.push(href)} style={({ pressed }) => [glass, { flexDirection: "row", minHeight: 66, borderRadius: 20 }, pressed && { transform: [{ scale: 0.985 }] }]}>
      <View style={{ width: 60, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center", boxShadow: `0px 8px 16px -8px ${kit.bg}` }}>
          <Icon name={icon} size={20} color={kit.fg} />
        </View>
      </View>
      <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center" }}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{label}</Text>
        <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.ink3, marginTop: 1 }}>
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
  const bottom = useTabBarSpace();
  const { viewer, signOut } = useAuth();
  const modules = useModules(viewer?.workspace?.id);
  const photo = useAvatar(viewer?.id);
  const [perm, setPerm] = useState<Permission | null>(null);
  const want = useNotifyPrefs(viewer?.id, viewer?.role === "admin");
  const kinds = kindsOn(want, viewer?.role === "admin");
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
      .channel(topic(`me-support:${orgId}`))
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
    <ScrollView style={{ flex: 1, backgroundColor: "transparent" }} contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 14, paddingBottom: bottom }}>
      {/* Your kit */}
      <Animated.View entering={FadeInDown.duration(420)} style={{ backgroundColor: kit.bg, backgroundImage: `linear-gradient(150deg, ${kit.bg} 30%, ${kit.away} 140%)`, padding: 18, borderRadius: 24, flexDirection: "row", alignItems: "center", gap: 14, boxShadow: `0px 18px 36px -18px ${kit.bg}` }}>
        {photo ? <Square person={{ id: viewer.id, name: viewer.name, role: viewer.role, title: viewer.title, management: false, joined: "" }} size={58} ring={kit.away} /> : <Avatar name={viewer.name} kit={{ ...kit, bg: kit.away }} size={58} />}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: font.uiBlack, fontSize: 21, letterSpacing: 0.3, textTransform: "uppercase", color: kit.fg }}>
            {viewer.name}
          </Text>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, letterSpacing: 0.9, textTransform: "uppercase", color: kit.sub, marginTop: 3 }}>
            {[viewer.title, ROLE_LABEL[viewer.role]].filter(Boolean).join(" · ")}
          </Text>
          <Text style={{ fontFamily: font.ui, fontSize: 13, color: kit.sub, marginTop: 6 }}>{viewer.workspace?.name ?? "No workspace"}</Text>
        </View>
      </Animated.View>

      {/* Workspace */}
      {viewer.workspace && (
        <Animated.View entering={FadeInDown.delay(80).duration(420)} style={{ gap: 6 }}>
          <T v="label">{isAdmin ? "Workspace · admin" : "Workspace"}</T>
          {drivesForWork(viewer) && modules.field && <Row icon="Navigate" kit={KITS[4]!} label="My trips" sub="Kilometres by odometer: start, arrive, scan" href="/trips" />}
          <Row icon="Timer" kit={KITS[3]!} label="Diary" sub={isAdmin ? "Meetings, calls and deadlines: yours, and the diaries you keep" : "What's in your diary, with reminders"} href="/diary" />
          {/* Deliveries & stock: those who run it, and field technicians who use stock on jobs (not developers or the rest, 2026-12-08) */}
          {modules.operations && (isAdmin || viewer.role === "operations" || drivesForWork(viewer)) && <Row icon="Box" kit={KITS[6]!} label="Deliveries & stock" sub={isAdmin || viewer.role === "operations" ? "What's on its way, what's on the shelf" : "What's on the shelf: record what you use on a job"} href="/operations" />}
          {isAdmin && <Row icon="Signature" kit={KITS[5]!} label="Notes" sub="Your notepad: only you can read it" href="/notes" />}
          {!isAdmin && viewer.role === "operations" && modules.sales && <Row icon="Briefcase" kit={KITS[1]!} label="Pipeline" sub="Deals from first call to signed" href="/pipeline" />}
          <Row icon="People" kit={KITS[0]!} label="People" sub="Everyone, and Management & Admins" href="/people" />
          <Row icon="Building" kit={KITS[2]!} label="Clients" sub="Who we look after, who to call, their sites" href="/clients" />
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
              {modules.sales && <Row icon="Briefcase" kit={KITS[1]!} label="Pipeline" sub="Deals from first call to signed" href="/pipeline" />}
            </>
          )}
        </Animated.View>
      )}

      {/* Notifications: their own screen */}
      <Animated.View entering={FadeInDown.delay(160).duration(420)} style={{ gap: 6 }}>
        <T v="label">Notifications</T>
        <Row
          icon="Bell"
          kit={KITS[4]!}
          label="Notifications"
          sub={perm === "denied" ? "Blocked in Android settings" : `${kinds.on} of ${kinds.total} kinds on${want.popup ? " · pop-ups on" : " · pop-ups off"}`}
          href="/notifications"
          badge={perm === "denied" ? { text: "Off", kit: KITS[5] } : undefined}
        />
      </Animated.View>

      {/* Settings */}
      <Animated.View entering={FadeInDown.delay(240).duration(420)} style={{ gap: 6 }}>
        <T v="label">Settings</T>
        <Row icon="Sliders" kit={KITS[3]!} label="Settings" sub={viewer.role === "admin" ? "Profile, preferences, security, and the workspace" : "Profile, preferences and security"} href="/settings" />
        <Button label="Sign out" tone="danger" icon="Logout" onPress={signOut} />
      </Animated.View>

      <View style={{ alignItems: "center", marginTop: 18, opacity: 0.5 }}>
        <Logo width={110} color={color.forest700} />
      </View>
    </ScrollView>
  );
}
