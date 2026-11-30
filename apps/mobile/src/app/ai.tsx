import * as Haptics from "@/lib/haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SnagAvatar } from "@/components/ai-mark";
import { Icon } from "@/components/ui";
import { actAi, askAi } from "@/lib/ai";
import { SNAG_AI, type AiActResult, type AiCard, type AiTurn } from "@/lib/ai-types";
import { goBack } from "@/lib/nav";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";

/*
 * Snag AI on the phone: ask in plain words, get a short answer with the
 * tickets, clients and figures it's about. Ask it to log or move something
 * and it prepares a card; nothing changes until you tap to confirm. The
 * conversation stays while the app is open.
 */

type Turn = AiTurn & { id: number; done?: Record<string, AiActResult>; failed?: boolean; question?: string };
let turns: Turn[] = [];
let busy = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const setTurns = (t: Turn[]) => ((turns = t), emit());
const setBusy = (b: boolean) => ((busy = b), emit());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
let seq = 0;

const SLA_TONE: Record<string, string> = { ok: color.ok, risk: color.risk, breached: color.breach, paused: "#5b6db5", met: color.ok, missed: color.breach };

function CardView({ card, done, onDo }: { card: AiCard; done?: AiActResult; onDo: (c: Extract<AiCard, { type: "proposal" }>) => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const [left, setLeft] = useState(false);
  if (card.type === "ticket")
    return (
      <Pressable onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: card.id } })} style={({ pressed }) => ({ borderWidth: 1, borderColor: color.sand300, backgroundColor: pressed ? color.sand50 : color.paper, padding: 10, flexDirection: "row", gap: 8, alignItems: "center" })}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 10.5, color: color.ink3 }}>
            {card.code} · {card.status}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>
            {card.title}
          </Text>
        </View>
        <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: SLA_TONE[card.sla] }}>{card.slaText}</Text>
      </Pressable>
    );
  if (card.type === "client")
    return (
      <Pressable onPress={() => router.push({ pathname: "/client/[id]", params: { id: card.id } })} style={({ pressed }) => ({ borderWidth: 1, borderColor: color.sand300, backgroundColor: pressed ? color.sand50 : color.paper, padding: 10 })}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>{card.name}</Text>
        <Text numberOfLines={1} style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
          {card.line}
        </Text>
      </Pressable>
    );
  if (card.type === "figure")
    return (
      <View style={{ borderWidth: 1, borderColor: color.sand300, backgroundColor: color.paper, padding: 10, flexGrow: 1, minWidth: "47%" }}>
        <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 0.8, color: color.ink3, textTransform: "uppercase" }}>{card.label}</Text>
        <Text style={{ fontFamily: font.monoMedium, fontSize: 18, color: color.ink, marginTop: 2 }}>{card.value}</Text>
        {card.note ? <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>{card.note}</Text> : null}
      </View>
    );
  const verb = card.kind === "log_ticket" ? "Log it" : card.kind === "move_ticket" ? "Do it" : card.kind === "ticket_update" ? "Post it" : "Add it";
  return (
    <Animated.View entering={FadeInUp.duration(260)} style={{ alignSelf: "stretch", borderWidth: 1, borderColor: left ? color.sand300 : SNAG_AI.bg, borderLeftWidth: 4, backgroundColor: color.paper, opacity: left ? 0.6 : 1 }}>
      <View style={{ padding: 12, gap: 6 }}>
        <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, letterSpacing: 1, color: SNAG_AI.bg, textTransform: "uppercase" }}>Ready when you are</Text>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{card.heading}</Text>
        {card.lines.map(([k, v]) => (
          <View key={k} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            <Text style={{ width: 78, fontFamily: font.ui, fontSize: 13, color: color.ink3 }}>{k}</Text>
            <Text style={{ flex: 1, flexShrink: 1, fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink }}>{v}</Text>
          </View>
        ))}
      </View>
      {done ? (
        <View style={{ borderTopWidth: 1, borderTopColor: done.ok ? color.forest200 : "#efc2bb", backgroundColor: done.ok ? color.forest50 : "#fbe9e6", padding: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {done.ok && <Icon name="Check" size={15} color={color.forest700} />}
          <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 13, color: done.ok ? color.forest800 : color.breach }}>{done.ok ? done.message : done.error}</Text>
          {done.ok && done.ticketId ? (
            <Pressable onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: done.ticketId! } })} hitSlop={8}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700, textDecorationLine: "underline" }}>Open</Text>
            </Pressable>
          ) : null}
        </View>
      ) : left ? (
        <Text style={{ borderTopWidth: 1, borderTopColor: color.sand300, padding: 10, fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>Left it.</Text>
      ) : (
        <View style={{ flexDirection: "row", gap: 6, padding: 8, borderTopWidth: 1, borderTopColor: color.sand300 }}>
          <Pressable
            disabled={pending}
            onPress={async () => {
              setPending(true);
              void Haptics.selectionAsync();
              await onDo(card);
              setPending(false);
            }}
            style={({ pressed }) => ({ flex: 1, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: SNAG_AI.bg, opacity: pending || pressed ? 0.75 : 1 })}
          >
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: "#fff" }}>{pending ? "Doing it…" : verb}</Text>
          </Pressable>
          <Pressable onPress={() => setLeft(true)} style={{ height: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.sand300 }}>
            <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.ink2 }}>Not now</Text>
          </Pressable>
        </View>
      )}
    </Animated.View>
  );
}

export default function AiScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const list = useSyncExternalStore(subscribe, () => turns);
  const thinking = useSyncExternalStore(subscribe, () => busy);
  const [text, setText] = useState("");
  const scroller = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const orgId = viewer?.workspace?.id;
  const first = viewer?.firstName ?? "there";
  const isAdmin = viewer?.role === "admin";
  const drives = /technician|field/i.test(viewer?.title ?? "");
  const suggestions = isAdmin ? ["What's breaching right now?", "How did we do this month?", "Which clients need attention?"] : ["What's on my plate?", "My follow-ups", drives ? "How many km have I done this month?" : "What did I close this week?"];

  useEffect(() => {
    const t = setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [list.length, thinking]);

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy || !orgId) return;
    // Android keyboards can re-commit text still being composed: clear the field itself too.
    setText("");
    input.current?.clear();
    void Haptics.selectionAsync();
    const next: Turn[] = [...turns, { id: ++seq, role: "user", text: question }];
    setTurns(next);
    setBusy(true);
    const history = next.filter((t, i) => !t.failed && !(t.role === "user" && next[i + 1]?.failed));
    const answer = await askAi(orgId, history, { page: "phone" });
    setBusy(false);
    setTurns([...turns, answer.ok ? { id: ++seq, role: "assistant", text: answer.reply, cards: answer.cards } : { id: ++seq, role: "assistant", text: answer.error, cards: [], failed: true, question }]);
  };

  const act = async (turnId: number, card: Extract<AiCard, { type: "proposal" }>) => {
    if (!orgId) return;
    const result = await actAi(orgId, card);
    void Haptics.notificationAsync(result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    setTurns(turns.map((t) => (t.id === turnId ? { ...t, done: { ...(t.done ?? {}), [card.id]: result } } : t)));
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: color.sand200 }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: color.sand300, backgroundColor: color.paper }}>
        <SnagAvatar size={38} thinking={thinking} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 16, color: color.ink }}>Snag AI</Text>
          <Text numberOfLines={1} style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
            {isAdmin ? "Admin · sees the whole workspace" : `${viewer?.title ?? "User"} · sees your work`}
          </Text>
        </View>
        {list.length > 0 && (
          <Pressable onPress={() => setTurns([])} hitSlop={8} style={{ paddingHorizontal: 10, height: 34, justifyContent: "center", borderWidth: 1, borderColor: color.sand300 }}>
            <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: color.ink2 }}>New</Text>
          </Pressable>
        )}
        <Pressable onPress={goBack} accessibilityLabel="Close Snag AI" hitSlop={10} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
          <Icon name="Close" size={20} color={color.ink2} />
        </Pressable>
      </View>

      <ScrollView ref={scroller} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        {list.length === 0 && (
          <Animated.View entering={FadeInDown.duration(400)} style={{ paddingTop: 20, gap: 10 }}>
            <Text style={{ fontFamily: font.display, fontSize: 28, lineHeight: 34, color: color.ink }}>
              What do you need, <Text style={{ fontFamily: font.displayItalic, color: SNAG_AI.bg }}>{first}?</Text>
            </Text>
            <Text style={{ fontFamily: font.ui, fontSize: 14, color: color.ink3 }}>Ask about your work, or tell me to log something. I prepare it; you confirm it.</Text>
            <View style={{ gap: 6, marginTop: 8 }}>
              {suggestions.map((q, i) => (
                <Animated.View key={q} entering={FadeInDown.delay(80 + i * 60).duration(320)}>
                  <Pressable onPress={() => void send(q)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", padding: 12, borderWidth: 1, borderColor: color.sand300, backgroundColor: pressed ? color.sand50 : color.paper })}>
                    <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 14.5, color: color.ink }}>{q}</Text>
                    <Icon name="ArrowRight" size={15} color={color.ink3} />
                  </Pressable>
                </Animated.View>
              ))}
            </View>
          </Animated.View>
        )}
        {list.map((t) =>
          t.role === "user" ? (
            <Animated.View key={t.id} entering={FadeIn.duration(200)} style={{ alignSelf: "flex-end", maxWidth: "86%", borderWidth: 1, borderColor: color.sand300, backgroundColor: color.sand50, padding: 10 }}>
              <Text style={{ fontFamily: font.ui, fontSize: 15, color: color.ink }}>{t.text}</Text>
            </Animated.View>
          ) : (
            <Animated.View key={t.id} entering={FadeInDown.duration(260)} style={{ flexDirection: "row", gap: 10 }}>
              <SnagAvatar size={26} />
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={{ fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: t.failed ? color.breach : color.ink }}>{t.text}</Text>
                {t.failed && t.question ? (
                  <Pressable
                    onPress={() => {
                      setTurns(turns.filter((x) => x.id !== t.id && !(x.role === "user" && x.text === t.question && x.id === t.id - 1)));
                      void send(t.question!);
                    }}
                    style={{ alignSelf: "flex-start", height: 36, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, borderColor: color.sand300, backgroundColor: color.paper }}
                  >
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>Try again</Text>
                  </Pressable>
                ) : null}
                {t.cards && t.cards.length > 0 && (
                  <View style={t.cards.every((c) => c.type === "figure") ? { gap: 6, flexDirection: "row", flexWrap: "wrap" } : { gap: 6, alignSelf: "stretch" }}>
                    {t.cards.map((c, i) => (
                      <CardView key={c.type === "proposal" ? c.id : `${c.type}-${i}`} card={c} done={c.type === "proposal" ? t.done?.[c.id] : undefined} onDo={(card) => act(t.id, card)} />
                    ))}
                  </View>
                )}
              </View>
            </Animated.View>
          ),
        )}
        {thinking && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SnagAvatar size={26} thinking />
            <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink3 }}>Looking into it…</Text>
          </View>
        )}
      </ScrollView>

      <View style={{ padding: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 1, borderTopColor: color.sand300, backgroundColor: color.paper }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, borderWidth: 1, borderColor: text ? SNAG_AI.bg : color.sand300, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 }}>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={2000}
            placeholder="Ask, or say “log a ticket for…”"
            placeholderTextColor="#9aa39f"
            style={{ flex: 1, maxHeight: 110, minHeight: 36, fontFamily: font.ui, fontSize: 16, color: color.ink, paddingVertical: 6 }}
          />
          <Pressable disabled={thinking || !text.trim()} onPress={() => void send(text)} accessibilityLabel="Send" style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: SNAG_AI.bg, opacity: thinking || !text.trim() ? 0.4 : 1 }}>
            <Icon name="Send" size={17} color="#fff" />
          </Pressable>
        </View>
        <Text style={{ fontFamily: font.ui, fontSize: 11, color: color.ink3, marginTop: 6 }}>Snag AI only sees what you can see, and changes nothing until you confirm.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}
