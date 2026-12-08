import * as Clipboard from "expo-clipboard";
import { createContext, useContext, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { AiMark } from "@/components/ai-mark";
import { postApi } from "@/lib/api";
import * as Haptics from "@/lib/haptics";
import type { ChatTranscript } from "@/lib/chat-core";
import type { Kit } from "@/lib/kits";
import { font } from "@/lib/theme";

/*
 * Voice notes written out by Snag AI: a "Transcribe" link under the
 * player; the words appear in the bubble, in the language spoken, with
 * "Show English" when it wasn't English. Done once per voice note on the
 * server and shared with everyone in the conversation (the same as the
 * console).
 */

export type TranscriptsApi = {
  get: (path: string) => ChatTranscript | undefined;
  /** Resolves with an error message, or null when it worked. */
  request: (path: string) => Promise<string | null>;
};
export const TranscriptsContext = createContext<TranscriptsApi | null>(null);

export async function requestTranscript(path: string): Promise<{ transcript: ChatTranscript } | { error: string }> {
  const j = await postApi<{ ok?: boolean; transcript?: ChatTranscript; error?: string }>("/api/chat/transcribe", { path }, { ok: false, error: "Couldn't reach the server. Check the connection and try again." });
  return j.ok && j.transcript ? { transcript: j.transcript } : { error: j.error ?? "Couldn't write that out. Try again." };
}

export function VoiceTranscript({ path, kit }: { path: string; kit: Kit }) {
  const api = useContext(TranscriptsContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [english, setEnglish] = useState(false);
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!api) return null;
  const t = api.get(path);

  if (!t)
    return (
      <View style={{ gap: 2 }}>
        <Pressable
          onPress={async () => {
            setBusy(true);
            setError(null);
            setError(await api.request(path));
            setBusy(false);
          }}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Transcribe this voice note"
          hitSlop={8}
          style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 3 }, pressed && { opacity: 0.6 }]}
        >
          <AiMark size={13} color={kit.fg} thinking={busy} />
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: kit.fg, textDecorationLine: busy ? "none" : "underline" }}>{busy ? "Writing it out…" : "Transcribe"}</Text>
        </Pressable>
        {error && <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: kit.fg, opacity: 0.85 }}>{error}</Text>}
      </View>
    );

  const text = english && t.english ? t.english : t.body;
  const long = text.length > 280;
  return (
    <Animated.View entering={FadeIn.duration(320)} style={{ borderLeftWidth: 2, borderLeftColor: kit.fg, paddingLeft: 8, gap: 3, maxWidth: 236 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <AiMark size={11} color={kit.fg} />
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 10, letterSpacing: 0.6, color: kit.fg, opacity: 0.85 }}>TRANSCRIPT</Text>
        {t.language && text !== "" && (
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, color: kit.fg, borderWidth: 1, borderColor: kit.fg, paddingHorizontal: 4, opacity: 0.85, borderRadius: 7 }}>{english && t.english ? "English" : t.language}</Text>
        )}
      </View>
      {text ? (
        <Text numberOfLines={long && !all ? 6 : undefined} selectable style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: kit.fg }}>
          {text}
        </Text>
      ) : (
        <Text style={{ fontFamily: font.ui, fontStyle: "italic", fontSize: 13, color: kit.fg, opacity: 0.8 }}>No speech in this voice note.</Text>
      )}
      {(long || t.english || text !== "") && (
        <View style={{ flexDirection: "row", gap: 14 }}>
          {text !== "" && (
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(text);
                void Haptics.selectionAsync();
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
              hitSlop={8}
              accessibilityLabel="Copy transcript"
            >
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, color: kit.fg, textDecorationLine: "underline" }}>{copied ? "Copied" : "Copy"}</Text>
            </Pressable>
          )}
          {long && (
            <Pressable onPress={() => setAll((v) => !v)} hitSlop={8}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, color: kit.fg, textDecorationLine: "underline" }}>{all ? "Show less" : "Show all"}</Text>
            </Pressable>
          )}
          {t.english && (
            <Pressable onPress={() => setEnglish((v) => !v)} hitSlop={8}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, color: kit.fg, textDecorationLine: "underline" }}>{english ? `Show ${t.language ?? "original"}` : "Show English"}</Text>
            </Pressable>
          )}
        </View>
      )}
    </Animated.View>
  );
}
