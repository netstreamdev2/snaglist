import * as Haptics from "@/lib/haptics";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { router } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInUp, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SnagAvatar } from "@/components/ai-mark";
import { Icon } from "@/components/ui";
import { actAi, askAi, hearAi } from "@/lib/ai";
import { SNAG_AI, type AiActResult, type AiCard, type AiTurn } from "@/lib/ai-types";
import { goBack } from "@/lib/nav";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { glassBackdrop, frostedPaper } from "@/components/glass";

/*
 * Snag AI on the phone: ask in plain words, get a short answer with the
 * tickets, clients and figures it's about. Ask it to log or move something
 * and it prepares a card; nothing changes until you tap to confirm. The
 * conversation stays while the app is open. Or speak: the mic records up
 * to a minute, the web app transcribes it (nothing is kept) and the words
 * land in the box, like dictation, to check and edit before you send.
 */

const VOICE_MAX_MS = 60_000;
const VOICE = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };

type Turn = AiTurn & { id: number; done?: Record<string, AiActResult>; failed?: boolean; question?: string; voice?: { language: string | null; english: string | null } };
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
      <Pressable onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: card.id } })} style={({ pressed }) => ({ borderWidth: 1, ...frostedPaper, backgroundColor: pressed ? "rgba(255,253,249,0.96)" : frostedPaper.backgroundColor, padding: 10, flexDirection: "row", gap: 8, alignItems: "center", borderRadius: 12 })}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 10.5, color: color.ink3 }}>
            {card.code} · {card.status}
          </Text>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>
            {card.title}
          </Text>
        </View>
        <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: SLA_TONE[card.sla] }}>{card.slaText}</Text>
      </Pressable>
    );
  if (card.type === "client")
    return (
      <Pressable onPress={() => router.push({ pathname: "/client/[id]", params: { id: card.id } })} style={({ pressed }) => ({ borderWidth: 1, ...frostedPaper, backgroundColor: pressed ? "rgba(255,253,249,0.96)" : frostedPaper.backgroundColor, padding: 10, borderRadius: 12 })}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>{card.name}</Text>
        <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
          {card.line}
        </Text>
      </Pressable>
    );
  if (card.type === "figure")
    return (
      <View style={{ borderWidth: 1, ...frostedPaper, padding: 10, flexGrow: 1, minWidth: "47%", borderRadius: 12 }}>
        <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 0.8, color: color.ink3, textTransform: "uppercase" }}>{card.label}</Text>
        <Text style={{ fontFamily: font.monoMedium, fontSize: 18, color: color.ink, marginTop: 2 }}>{card.value}</Text>
        {card.note ? <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>{card.note}</Text> : null}
      </View>
    );
  const verb = card.kind === "log_ticket" ? "Log it" : card.kind === "move_ticket" ? "Do it" : card.kind === "ticket_update" ? "Post it" : "Add it";
  return (
    <Animated.View entering={FadeInUp.duration(260)} style={{ alignSelf: "stretch", borderWidth: 1, borderColor: left ? color.sand300 : SNAG_AI.bg, borderLeftWidth: 4, backgroundColor: color.paper, opacity: left ? 0.6 : 1, borderRadius: 12, overflow: "hidden" }}>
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
        <View style={{ borderTopWidth: 1, borderTopColor: done.ok ? color.forest200 : "#efc2bb", backgroundColor: done.ok ? color.forest50 : "#fbe9e6", padding: 10, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12 }}>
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
            style={({ pressed }) => ({ flex: 1, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: SNAG_AI.bg, opacity: pending || pressed ? 0.75 : 1, borderRadius: 12 })}
          >
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: "#fff" }}>{pending ? "Doing it…" : verb}</Text>
          </Pressable>
          <Pressable onPress={() => setLeft(true)} style={{ height: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.sand300, borderRadius: 12 }}>
            <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.ink2 }}>Not now</Text>
          </Pressable>
        </View>
      )}
    </Animated.View>
  );
}

/** Speaking: a live meter shaped like a voice, the minute running out, cancel or ask. Then "hearing". */
function VoiceBar({ recording, level, ms, onCancel, onAsk }: { recording: boolean; level: number; ms: number; onCancel: () => void; onAsk: () => void }) {
  return (
    <Animated.View entering={FadeInUp.duration(200)} style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 54, paddingHorizontal: 8, borderWidth: 1, borderColor: SNAG_AI.bg, backgroundColor: "#f4f2ff", borderRadius: 16 }}>
      {recording ? (
        <>
          <View style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: SNAG_AI.bg, borderRadius: 10 }}>
            <Icon name="Mic" size={16} color="#fff" />
          </View>
          <View style={{ flex: 1, height: 30, flexDirection: "row", alignItems: "center", gap: 2, overflow: "hidden" }}>
            {Array.from({ length: 28 }, (_, i) => {
              const v = level * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7 + ms / 160)));
              return <View key={i} style={{ width: 3, borderRadius: 1.5, height: Math.max(3, Math.round(v * 26)), backgroundColor: v > 0.04 ? SNAG_AI.bg : "#c9c4ef" }} />;
            })}
          </View>
          <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink2 }}>
            {Math.floor(ms / 1000)}s<Text style={{ color: color.ink3 }}>/60</Text>
          </Text>
          <Pressable onPress={onCancel} accessibilityLabel="Cancel" hitSlop={6} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
            <Icon name="Close" size={18} color={color.ink2} />
          </Pressable>
          <Pressable onPress={onAsk} accessibilityLabel="Done: put the words in the box" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 12, backgroundColor: SNAG_AI.bg, opacity: pressed ? 0.85 : 1, borderRadius: 12 })}>
            <Icon name="Check" size={15} color="#fff" />
            <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: "#fff" }}>Done</Text>
          </Pressable>
        </>
      ) : (
        <>
          <SnagAvatar size={28} thinking />
          <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 14, color: color.ink2 }}>Hearing you…</Text>
        </>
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

  const send = async (q: string, voice?: Turn["voice"]) => {
    const question = q.trim();
    if (!question || busy || !orgId) return;
    // Android keyboards can re-commit text still being composed: clear the field itself too.
    if (!voice) {
      setText("");
      input.current?.clear();
    }
    void Haptics.selectionAsync();
    const next: Turn[] = [...turns, { id: ++seq, role: "user", text: question, voice }];
    setTurns(next);
    setBusy(true);
    const history = next.filter((t, i) => !t.failed && !(t.role === "user" && next[i + 1]?.failed));
    const answer = await askAi(orgId, history, { page: "phone" });
    setBusy(false);
    setTurns([...turns, answer.ok ? { id: ++seq, role: "assistant", text: answer.reply, cards: answer.cards } : { id: ++seq, role: "assistant", text: answer.error, cards: [], failed: true, question }]);
  };

  /* Speaking: record (with a live level), hear it back as text, then ask with it. */
  const recorder = useAudioRecorder(VOICE);
  const rec = useAudioRecorderState(recorder, 120);
  const recording = rec.isRecording;
  const [hearing, setHearing] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const starting = useRef(false);
  // Said in another language: offer the English version in the box instead.
  const [alt, setAlt] = useState<{ english: string; language: string | null; spoken: string } | null>(null);
  const level = rec.metering === undefined ? 0 : Math.max(0, Math.min(1, (rec.metering + 55) / 50));
  const startVoice = async () => {
    setMicNote(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return setMicNote("Snaglist needs the microphone for that. Allow it in Android settings.");
    if (starting.current || recorder.isRecording) return;
    starting.current = true;
    input.current?.blur();
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      try {
        await recorder.prepareToRecordAsync();
      } catch {
        // A session left open (a double tap, a reload): close it and prepare again.
        await recorder.stop().catch(() => undefined);
        await recorder.prepareToRecordAsync();
      }
      recorder.record();
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      setMicNote("The microphone didn't start. Try again.");
    } finally {
      starting.current = false;
    }
  };
  const stopVoice = async (keep: boolean) => {
    const ms = rec.durationMillis;
    await recorder.stop().catch(() => undefined);
    await setAudioModeAsync({ allowsRecording: false });
    if (!keep || !recorder.uri || !orgId) return;
    if (ms < 600) return setMicNote("Hold on a little longer, then tap Ask.");
    void Haptics.selectionAsync();
    setHearing(true);
    const heard = await hearAi(orgId, recorder.uri);
    setHearing(false);
    if (!heard.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return setMicNote(heard.error);
    }
    // Like dictation: the words land in the box (after anything already typed) to check and edit, then Send.
    const next = text.trim() ? `${text.trimEnd()} ${heard.text}` : heard.text;
    setText(next);
    setAlt(heard.english && heard.english !== heard.text ? { english: heard.english, language: heard.language, spoken: heard.text } : null);
    setTimeout(() => input.current?.focus(), 120);
  };
  // A minute at most: then it asks with what it has.
  const stopRef = useRef(stopVoice);
  useEffect(() => {
    stopRef.current = stopVoice;
  });
  useEffect(() => {
    if (recording && rec.durationMillis >= VOICE_MAX_MS) void stopRef.current(true);
  }, [recording, rec.durationMillis]);

  const act = async (turnId: number, card: Extract<AiCard, { type: "proposal" }>) => {
    if (!orgId) return;
    const result = await actAi(orgId, card);
    void Haptics.notificationAsync(result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    setTurns(turns.map((t) => (t.id === turnId ? { ...t, done: { ...(t.done ?? {}), [card.id]: result } } : t)));
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, ...glassBackdrop }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.8)", backgroundColor: "rgba(247,242,233,0.72)"}}>
        <SnagAvatar size={38} thinking={thinking} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 16, color: color.ink }}>Snag AI</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
            {isAdmin ? "Admin · sees the whole workspace" : `${viewer?.title ?? "User"} · sees your work`}
          </Text>
        </View>
        {list.length > 0 && (
          <Pressable onPress={() => setTurns([])} hitSlop={8} style={{ paddingHorizontal: 10, height: 34, justifyContent: "center", borderWidth: 1, borderColor: color.sand300, borderRadius: 12 }}>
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
                  <Pressable onPress={() => void send(q)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", padding: 12, borderWidth: 1, ...frostedPaper, backgroundColor: pressed ? "rgba(255,253,249,0.96)" : frostedPaper.backgroundColor, borderRadius: 12 })}>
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
            <Animated.View key={t.id} entering={FadeIn.duration(200)} style={{ alignSelf: "flex-end", maxWidth: "86%", alignItems: "flex-end", gap: 4 }}>
              <View style={{ borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", padding: 10, borderRadius: 12 }}>
                <Text selectable style={{ fontFamily: font.ui, fontSize: 15, color: color.ink }}>{t.text}</Text>
              </View>
              {t.voice && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Icon name="Mic" size={11} color={color.ink3} />
                  <Text style={{ flexShrink: 1, fontFamily: font.ui, fontSize: 11, color: color.ink3 }}>
                    Spoken{t.voice.language && !/^en/i.test(t.voice.language) ? ` · ${t.voice.language}` : ""}
                    {t.voice.english ? <Text style={{ fontStyle: "italic" }}> · “{t.voice.english}”</Text> : null}
                  </Text>
                </View>
              )}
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
                    style={{ alignSelf: "flex-start", height: 36, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, ...frostedPaper, borderRadius: 12 }}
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

      <View style={{ padding: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 1, borderTopColor: color.sand300, backgroundColor: color.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
        {recording || hearing ? (
          <VoiceBar recording={recording} level={level} ms={rec.durationMillis} onCancel={() => void stopVoice(false)} onAsk={() => void stopVoice(true)} />
        ) : (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, borderWidth: 1, borderColor: text ? SNAG_AI.bg : color.sand300, paddingLeft: 12, paddingRight: 6, paddingVertical: 6, borderRadius: 12 }}>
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
          <Pressable onPress={() => void startVoice()} accessibilityLabel="Speak (the words go in the box)" style={({ pressed }) => ({ width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: text.trim() ? color.paper : SNAG_AI.bg, borderWidth: text.trim() ? 1 : 0, borderColor: color.sand300, opacity: pressed ? 0.8 : 1, borderRadius: 13 })}>
            <Icon name="Mic" size={19} color={text.trim() ? SNAG_AI.bg : "#fff"} />
          </Pressable>
          {text.trim() ? (
            <Animated.View entering={ZoomIn.duration(180)}>
              <Pressable disabled={thinking} onPress={() => void send(text)} accessibilityLabel="Send" style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: SNAG_AI.bg, opacity: thinking ? 0.4 : 1, borderRadius: 13 }}>
                <Icon name="Send" size={17} color="#fff" />
              </Pressable>
            </Animated.View>
          ) : null}
        </View>
        )}
        {alt && text.includes(alt.spoken) && !recording && !hearing && (
          <Animated.View entering={FadeIn.duration(200)} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6 }}>
            <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>Heard in {alt.language ?? "another language"}.</Text>
            <Pressable
              hitSlop={8}
              onPress={() => {
                setText(text.replace(alt.spoken, alt.english));
                setAlt(null);
              }}
            >
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: SNAG_AI.bg, textDecorationLine: "underline" }}>Use the English</Text>
            </Pressable>
          </Animated.View>
        )}
        {micNote && <Text style={{ fontFamily: font.uiMedium, fontSize: 12, color: color.breach, marginTop: 6 }}>{micNote}</Text>}
        <Text style={{ fontFamily: font.ui, fontSize: 11, color: color.ink3, marginTop: 6 }}>Snag AI only sees what you can see, and changes nothing until you confirm.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}
