import * as Haptics from "@/lib/haptics";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Square } from "@/components/person-select";
import { useNow } from "@/components/tickets";
import { Icon, T } from "@/components/ui";
import { firstName, type ChatChannel, type ChatPerson } from "@/lib/chat-core";
import { loadChannels, openDm } from "@/lib/chat-data";
import { chatPeople, lastMessages, usePresence } from "@/lib/chat-mobile";
import { kitFor } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glass, glassInset, useTabBarSpace } from "@/components/glass";
import { goBack } from "@/lib/nav";

const ORDER = ["general", "support", "field", "dev"];
const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
};
type Last = Awaited<ReturnType<typeof lastMessages>>[string];

/** Every conversation: the workspace's channels, then your direct messages, live, with unread counts. */
export default function Chat() {
  const insets = useSafeAreaInsets();
  const bottom = useTabBarSpace();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";
  const now = useNow(30000);
  const [channels, setChannels] = useState<ChatChannel[] | null>(null);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [lasts, setLasts] = useState<Record<string, Last>>({});
  const { online } = usePresence(orgId, me);
  const [refreshing, setRefreshing] = useState(false);
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    if (!orgId || !me) return;
    const ps = await chatPeople(orgId);
    const cs = await loadChannels(supabase, orgId, me, ps);
    setPeople(ps);
    setChannels(cs);
    setLasts(await lastMessages(cs.map((c) => c.id)));
  }, [orgId, me]);

  // Fresh every time you come back to the tab (read markers move as you read).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!orgId) return;
    const reload = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 300);
    };
    const ch = supabase
      .channel(topic(`chat-list:${orgId}:${me}`))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `org_id=eq.${orgId}` }, reload)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_channels", filter: `org_id=eq.${orgId}` }, reload)
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(ch);
    };
  }, [orgId, me, load]);

  const sections = useMemo(() => {
    const cs = channels ?? [];
    const rooms = cs.filter((c) => c.kind === "channel").sort((a, b) => (ORDER.indexOf(a.name) + 1 || 99) - (ORDER.indexOf(b.name) + 1 || 99));
    const dms = cs.filter((c) => c.kind === "dm").sort((a, b) => (lasts[b.id]?.at ?? b.lastAt ?? "").localeCompare(lasts[a.id]?.at ?? a.lastAt ?? ""));
    return [...rooms.map((c) => ({ c, head: c === rooms[0] ? "Channels" : null })), ...dms.map((c) => ({ c, head: c === dms[0] ? "Direct messages" : null }))];
  }, [channels, lasts]);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const preview = (c: ChatChannel) => {
    const l = lasts[c.id];
    if (!l) return c.kind === "dm" ? "Say hello" : (c.topic ?? "No messages yet");
    const who = l.author === me ? "You" : firstName(byId.get(l.author ?? "")?.name ?? "Someone");
    const what = l.deleted ? "Message deleted" : l.body || (l.files ? "📎 Attachment" : "");
    return c.kind === "dm" && l.author !== me ? what : `${who}: ${what}`;
  };

  const startDm = async (other: string) => {
    if (!orgId) return;
    setPicking(false);
    const id = await openDm(supabase, orgId, other);
    if (id) router.push({ pathname: "/chat/[id]", params: { id } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: "transparent", paddingTop: insets.top + 16 }}>
      <View style={{ paddingHorizontal: 16, flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
        {/* Chat opens from Today's top bar (2026-12-08), so it has a way back */}
        <Pressable onPress={() => goBack()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={({ pressed }) => [glass, { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", marginTop: 4 }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <View style={{ transform: [{ rotate: "180deg" }] }}>
            <Icon name="ArrowRight" size={18} color={color.ink} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 32, letterSpacing: -0.6, color: color.ink }}>
            Ch<Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>at.</Text>
          </Text>
          <T v="small">
            {viewer?.workspace?.name ?? "Your workspace"} · {online.size} online
          </T>
        </View>
        <Pressable onPress={() => (void Haptics.selectionAsync(), setPicking(true))} accessibilityRole="button" accessibilityLabel="New direct message" style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 16, borderRadius: 16, backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #3d7364 0%, #1a4f43 60%)", boxShadow: "0px 12px 24px -12px rgba(26,79,67,0.8)" }, pressed && { transform: [{ scale: 0.96 }] }]}>
          <Icon name="Plus" size={17} color={color.paper} />
          <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: color.paper }}>Message</Text>
        </Pressable>
      </View>
      <FlatList
        data={sections}
        keyExtractor={(s) => s.c.id}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[color.forest700]}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={<T v="small" style={{ textAlign: "center", marginTop: 24 }}>{channels === null ? "Loading…" : "No conversations yet."}</T>}
        renderItem={({ item: { c, head }, index }) => {
          const dm = c.kind === "dm";
          const kit = kitFor(dm ? (c.other ?? c.id) : `channel:${c.name}`);
          const l = lasts[c.id];
          const unread = c.unread > 0;
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 45).duration(300)}>
              {head && <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.1, color: color.ink3, marginTop: index ? 14 : 4, marginBottom: 4 }}>{head.toUpperCase()}</Text>}
              <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: c.id } })} style={({ pressed }) => [glass, { flexDirection: "row", minHeight: 68, borderRadius: 20 }, unread && { borderWidth: 2, borderColor: kit.bg }, pressed && { transform: [{ scale: 0.985 }] }]}>
                {dm && c.other ? (
                  <View style={{ width: 60, alignItems: "center", justifyContent: "center" }}>
                    <View>
                      <Square person={byId.get(c.other) ? { ...byId.get(c.other)!, role: "user", title: null, management: false, joined: "" } : null} size={42} />
                      <View style={{ position: "absolute", right: -3, bottom: -3, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: color.paper, backgroundColor: online.has(c.other) ? color.ok : color.sand400 }} />
                    </View>
                  </View>
                ) : (
                  <View style={{ width: 60, alignItems: "center", justifyContent: "center" }}>
                    <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center", boxShadow: `0px 8px 16px -8px ${kit.bg}` }}>
                      <Icon name="Hash" size={21} color={kit.fg} />
                    </View>
                  </View>
                )}
                <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ flex: 1, fontFamily: dm ? font.uiBold : font.uiBlack, fontSize: 15, letterSpacing: dm ? 0 : 0.3, textTransform: dm ? "none" : "uppercase", color: color.ink }}>
                      {c.name}
                    </Text>
                    {l && <Text style={{ fontFamily: font.mono, fontSize: 10, color: unread ? kit.bg : color.ink3 }}>{ago(l.at, now)}</Text>}
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
                    <Text numberOfLines={1} style={{ flex: 1, fontFamily: unread ? font.uiSemibold : font.ui, fontSize: 13, color: unread ? color.ink : color.ink3 }}>
                      {preview(c)}
                    </Text>
                    {unread && (
                      <Animated.View entering={FadeIn.duration(200)} style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: kit.bg }}>
                        <Text style={{ fontFamily: font.monoMedium, fontSize: 10.5, color: kit.fg }}>{c.unread > 99 ? "99+" : c.unread}</Text>
                      </Animated.View>
                    )}
                  </View>
                </View>
              </Pressable>
            </Animated.View>
          );
        }}
      />
      <PeopleSheet open={picking} people={people.filter((p) => p.id !== me)} online={online} onPick={(id) => void startDm(id)} onClose={() => setPicking(false)} />
    </View>
  );
}

function PeopleSheet({ open, people, online, onPick, onClose }: { open: boolean; people: ChatPerson[]; online: Set<string>; onPick: (id: string) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");
  const rows = people.filter((p) => !q || `${p.name} ${p.title ?? ""}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || a.name.localeCompare(b.name));
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.5)" }}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <View style={{ flex: 1, justifyContent: "flex-end" }} pointerEvents="box-none">
          <Animated.View entering={SlideInDown.duration(300).easing(Easing.out(Easing.cubic))} exiting={SlideOutDown.duration(200)} style={{ maxHeight: "82%", backgroundColor: "#f6f1e7", paddingBottom: insets.bottom, borderTopLeftRadius: 28, borderTopRightRadius: 28, boxShadow: "0px -18px 40px -20px rgba(10,33,28,0.5)" }}>
            <View style={{ alignSelf: "center", width: 42, height: 5, borderRadius: 3, backgroundColor: "rgba(16,36,31,0.18)", marginTop: 10 }} />
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>
              <Text style={{ flex: 1, fontFamily: font.display, fontSize: 22, color: color.ink }}>
                Message <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>someone</Text>
              </Text>
              <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close" style={[glass, { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }]}>
                <Icon name="Close" size={16} color={color.ink} />
              </Pressable>
            </View>
            <View style={[glass, { marginHorizontal: 16, flexDirection: "row", alignItems: "center", height: 50, borderRadius: 16 }]}>
              <View style={{ width: 42, alignItems: "center" }}>
                <Icon name="Search" size={18} color={color.forest700} />
              </View>
              <TextInput value={q} onChangeText={setQ} placeholder="Search by name or title" placeholderTextColor="#9aa39f" autoCorrect={false} style={{ flex: 1, fontFamily: font.ui, fontSize: 16, color: color.ink }} />
            </View>
            <FlatList
              data={rows}
              keyExtractor={(p) => p.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, paddingTop: 10, gap: 6 }}
              renderItem={({ item: p, index }) => (
                <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).duration(220)}>
                  <Pressable onPress={() => onPick(p.id)} style={({ pressed }) => [glassInset, { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 62, paddingHorizontal: 12, borderRadius: 18 }, pressed && { backgroundColor: color.forest50 }]}>
                    <View>
                      <Square person={{ ...p, role: "user", title: p.title ?? null, management: false, joined: "" }} size={40} />
                      <View style={{ position: "absolute", right: -3, bottom: -3, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: color.paper, backgroundColor: online.has(p.id) ? color.ok : color.sand400 }} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{p.name}</Text>
                      <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>{p.title ?? "No title"} · {online.has(p.id) ? "online" : "offline"}</Text>
                    </View>
                    <Icon name="ArrowRight" size={16} color={color.ink3} />
                  </Pressable>
                </Animated.View>
              )}
            />
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
