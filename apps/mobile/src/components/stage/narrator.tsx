import { useState } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SnagAvatar } from "@/components/ai-mark";
import { Icon } from "@/components/ui";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";
import { AI_LIME, smoke, tint } from "./kit";

/*
 * Snag AI's voice on the stage: one line of what it noticed (the newest),
 * over the bottom bar. Tap it for everything it noticed, with what to do
 * about each, and the questions worth asking the caller (answers go into
 * the write-up).
 */

export type Insight = { key: string; tone: "ai" | "warn" | "info" | "good"; say: string; more?: string; action?: { label: string; onPress: () => void } };
export type AiStatusWord = "waiting" | "following" | "reading" | "writing" | "error" | "off";

const TONE: Record<Insight["tone"], string> = { ai: AI_LIME, warn: "#e0a040", info: "#9fc3e6", good: "#7fd1a8" };
const STATUS: Record<AiStatusWord, string> = {
  waiting: "Tell me what's wrong. I'll follow along.",
  following: "Following along…",
  reading: "Reading what you wrote…",
  writing: "Writing it up…",
  error: "I couldn't help just now. Carry on; I'll try again.",
  off: "Snag AI isn't set up here. Everything still works by hand.",
};

export function Narrator({ status, insights, questions, answers, onAnswer }: { status: AiStatusWord; insights: Insight[]; questions: string[]; answers: Record<string, string>; onAnswer: (q: string, a: string) => void }) {
  const [open, setOpen] = useState(false);
  // The line shows what it noticed last: the newest insight to appear, while it lasts.
  const [latest, setLatest] = useState<string | null>(null);
  const keys = insights.map((x) => x.key).join("|");
  const [lastKeys, setLastKeys] = useState(keys);
  if (keys !== lastKeys) {
    setLastKeys(keys);
    const fresh = insights.find((x) => !lastKeys.split("|").includes(x.key));
    if (fresh) setLatest(fresh.key);
  }
  const newest = insights.find((x) => x.key === latest) ?? insights[0];
  const busy = status === "reading" || status === "writing";
  const unanswered = questions.filter((q) => !answers[q]?.trim()).length;
  const line = busy ? STATUS[status] : (newest?.say ?? STATUS[status]);
  return (
    <>
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Snag AI: ${line}. ${insights.length} things noticed, ${questions.length} questions. Open.`}
        style={({ pressed }) => [smoke, { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(75,63,209,0.22)", borderColor: "rgba(198,243,107,0.22)", opacity: pressed ? 0.85 : 1 }]}
      >
        <SnagAvatar size={30} thinking={busy} />
        <Animated.Text key={line} entering={FadeIn.duration(220)} style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 13.5, lineHeight: 18, color: color.paper }}>
          {line}
        </Animated.Text>
        {questions.length > 0 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: unanswered ? AI_LIME : "rgba(255,255,255,0.14)" }}>
            <Text style={{ fontFamily: font.uiBold, fontSize: 12, color: unanswered ? "#1b1a3a" : color.paper }}>{unanswered ? `Ask ${unanswered}` : "Asked"}</Text>
          </View>
        )}
        {insights.length > 1 && !questions.length && <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: color.onDark2 }}>{insights.length}</Text>}
      </Pressable>
      {open && <NarratorSheet insights={insights} questions={questions} answers={answers} onAnswer={onAnswer} onClose={() => setOpen(false)} />}
    </>
  );
}

function NarratorSheet({ insights, questions, answers, onAnswer, onClose }: { insights: Insight[]; questions: string[]; answers: Record<string, string>; onAnswer: (q: string, a: string) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: "rgba(5,16,13,0.55)" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior="padding">
          <Animated.View
            entering={SlideInDown.duration(240)}
            style={{ maxHeight: "88%", borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: "#15132e", backgroundImage: `linear-gradient(180deg, ${tint("#4b3fd1", 0.5)} 0%, ${tint("#15132e", 1)} 55%)`, borderWidth: 1, borderColor: "rgba(198,243,107,0.2)", paddingBottom: insets.bottom + 12 }}
          >
            <View style={{ alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)", marginTop: 10 }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 6 }}>
              <SnagAvatar size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.display, fontSize: 24, color: color.paper }}>What I noticed</Text>
                <Text style={{ fontFamily: font.ui, fontSize: 13, color: "rgba(239,237,255,0.75)" }}>Snag AI reads along. You decide.</Text>
              </View>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" }}>
                <Icon name="Close" size={18} color={color.paper} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 10 }}>
              {insights.length === 0 && <Text style={{ fontFamily: font.ui, fontSize: 14.5, lineHeight: 21, color: "rgba(239,237,255,0.8)" }}>Nothing yet. Type what the caller said and I&apos;ll point out what matters.</Text>}
              {insights.map((x) => (
                <View key={x.key} style={{ flexDirection: "row", gap: 12, padding: 12, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.07)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" }}>
                  <View style={{ width: 9, height: 9, borderRadius: 3, marginTop: 6, backgroundColor: TONE[x.tone] }} />
                  <View style={{ flex: 1, gap: 8 }}>
                    <Text style={{ fontFamily: font.uiMedium, fontSize: 14.5, lineHeight: 20, color: color.paper }}>{x.say}</Text>
                    {x.more ? <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: "rgba(239,237,255,0.78)" }}>{x.more}</Text> : null}
                    {x.action && (
                      <Pressable
                        onPress={() => {
                          void Haptics.selectionAsync();
                          x.action!.onPress();
                          onClose();
                        }}
                        accessibilityRole="button"
                        style={({ pressed }) => ({ alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11, backgroundColor: pressed ? "#d6ff86" : AI_LIME })}
                      >
                        <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: "#1b1a3a" }}>{x.action.label}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))}
              {questions.length > 0 && (
                <View style={{ gap: 10, marginTop: 8 }}>
                  <Text style={{ fontFamily: font.uiBold, fontSize: 11.5, letterSpacing: 1.1, color: AI_LIME }}>ASK THE CALLER</Text>
                  {questions.map((q) => (
                    <View key={q} style={{ gap: 6, padding: 12, borderRadius: 18, backgroundColor: "rgba(255,253,249,0.95)" }}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, lineHeight: 20, color: color.ink }}>{q}</Text>
                      <TextInput
                        value={answers[q] ?? ""}
                        onChangeText={(a) => onAnswer(q, a)}
                        placeholder="What they said"
                        placeholderTextColor="#9aa39f"
                        maxLength={300}
                        multiline
                        style={{ minHeight: 44, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: color.sand100, fontFamily: font.ui, fontSize: 15, color: color.ink }}
                      />
                    </View>
                  ))}
                  <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 18, color: "rgba(239,237,255,0.7)" }}>Answers go into the write-up and onto the ticket.</Text>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}
