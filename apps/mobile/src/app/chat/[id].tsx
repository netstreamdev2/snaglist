import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Pressable, Text, TextInput, View } from "react-native";
import Animated, { Easing, SlideInLeft, SlideInRight } from "react-native-reanimated";
import Svg, { Polygon } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Icon, ScreenHeader, T } from "@/components/ui";
import { loadDirectory, loadMessages, sendMessage, type Message, type Person } from "@/lib/data";
import { kitFor } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/** One channel: messages as they arrive (newest at the bottom), and a composer above the keyboard. */
export default function ChannelScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id || !orgId) return;
    let live = true;
    Promise.all([loadMessages(id), loadDirectory(orgId)]).then(([m, p]) => {
      if (!live) return;
      setMessages(m);
      setPeople(p);
    });
    const ch = supabase
      .channel(`chat:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `channel_id=eq.${id}` }, (p) => {
        const m = p.new as { id: string; author: string | null; body: string; created_at: string };
        setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [{ id: m.id, author: m.author, body: m.body, at: m.created_at }, ...(prev ?? [])]));
      })
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [id, orgId]);

  async function send() {
    if (!orgId || !id || !draft.trim()) return;
    const text = draft;
    setDraft("");
    setError(null);
    const err = await sendMessage(orgId, id, text);
    if (err) {
      setError(err);
      setDraft(text);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  }

  const list = messages ?? [];
  return (
    <View style={{ flex: 1, backgroundColor: color.sand200, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={viewer?.workspace?.name} title={`#${name ?? "channel"}`} onBack={() => router.back()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <FlatList
          data={list}
          inverted
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 12, gap: 2 }}
          ListEmptyComponent={<T v="small" style={{ textAlign: "center", padding: 24 }}>{messages === null ? "Loading…" : "No messages yet. Say hello."}</T>}
          renderItem={({ item: m, index }) => {
            const older = list[index + 1];
            const grouped = older && older.author === m.author && new Date(m.at).getTime() - new Date(older.at).getTime() < 5 * 60e3;
            const person = m.author ? people.get(m.author) : undefined;
            const mine = m.author === viewer?.id;
            const kit = kitFor(m.author ?? "nobody");
            // The newest message slides in from its own side and settles (no bounce).
            const enter = index === 0 ? (mine ? SlideInRight : SlideInLeft).duration(260).easing(Easing.out(Easing.cubic)) : undefined;
            return (
              <Animated.View entering={enter} style={{ flexDirection: mine ? "row-reverse" : "row", alignItems: "flex-start", gap: 8, paddingTop: grouped ? 3 : 12 }}>
                {!mine && <View style={{ width: 32 }}>{!grouped && <Avatar name={person?.name ?? "?"} kit={kit} size={32} />}</View>}
                <View style={{ maxWidth: "78%", alignItems: mine ? "flex-end" : "flex-start" }}>
                  {!grouped && (
                    <View style={{ flexDirection: mine ? "row-reverse" : "row", alignItems: "baseline", gap: 6, marginBottom: 3, paddingHorizontal: 2 }}>
                      <Text numberOfLines={1} style={{ fontFamily: font.uiSemibold, fontSize: 12.5, color: kit.bg === color.sand400 ? color.ink : kit.bg }}>
                        {mine ? "You" : (person?.name ?? "Former member")}
                      </Text>
                      <Text style={{ fontFamily: font.mono, fontSize: 9.5, color: color.ink3 }}>{time.format(new Date(m.at))}</Text>
                    </View>
                  )}
                  <View>
                    {/* A square-cut tail on the first message of a run */}
                    {!grouped && (
                      <Svg width={8} height={8} style={{ position: "absolute", top: 0, [mine ? "right" : "left"]: -7 }}>
                        <Polygon points={mine ? "0,0 8,0 0,8" : "0,0 8,0 8,8"} fill={kit.bg} />
                      </Svg>
                    )}
                    <View style={{ backgroundColor: kit.bg, paddingHorizontal: 12, paddingVertical: 9 }}>
                      <Text style={{ fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: kit.fg }}>{m.body}</Text>
                    </View>
                  </View>
                </View>
              </Animated.View>
            );
          }}
        />
        {error && <Text style={{ fontFamily: font.uiMedium, color: color.breach, paddingHorizontal: 16, paddingBottom: 4 }}>{error}</Text>}
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, paddingBottom: 10 + insets.bottom, backgroundColor: color.paper, borderTopWidth: 1, borderTopColor: color.sand300 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={`Message #${name ?? "channel"}`}
            placeholderTextColor="#9aa39f"
            multiline
            maxLength={4000}
            style={{ flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderColor: color.sand300, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 15.5, color: color.ink, backgroundColor: color.sand50 }}
          />
          <Pressable onPress={send} disabled={!draft.trim()} accessibilityRole="button" accessibilityLabel="Send" style={({ pressed }) => [{ width: 46, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: draft.trim() ? color.forest700 : color.sand300 }, pressed && { opacity: 0.85 }]}>
            <Icon name="Send" size={20} color={draft.trim() ? color.paper : color.ink3} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
