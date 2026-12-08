import * as Haptics from "@/lib/haptics";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { color, font } from "@/lib/theme";
import { DESKS, PRIORITY, type Priority } from "@/lib/tickets";
import { openDuplicate, suggestTickets, type PastTicket, type TicketSuggestion } from "@/lib/ticket-suggest";
import { Icon } from "./ui";
import { frostedPaper } from "@/components/glass";

/*
 * Under New ticket's title: earlier tickets that say the same thing, with
 * how often and how they were logged (desk · category · priority). Tap one
 * and the form is set the same way, so repeat issues read the same in every
 * list. If the client picked already has it open, says so: add an update
 * there instead of logging it twice. Same logic as the console
 * (lib/ticket-suggest.ts, an exact copy).
 */

export function TitleSuggestions({ past, title, clientId, clientName, picked, onPick, ticketIdOf }: { past: PastTicket[]; title: string; clientId: string | null; clientName: string | null; picked: string | null; onPick: (s: TicketSuggestion) => void; ticketIdOf: (n: number) => string | undefined }) {
  const draft = { title, clientId, client: clientName };
  const list = suggestTickets(past, draft, 3);
  const dup = openDuplicate(past, draft);
  const show = list.length > 0 && picked === null;
  if (!show && !dup) return null;

  return (
    <View style={{ gap: 8 }}>
      {show && (
        <Animated.View entering={FadeIn.duration(180)} style={{ borderWidth: 1, ...frostedPaper, borderRadius: 16, overflow: "hidden" }}>
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.ink3, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 }}>{title.trim() ? "LOGGED BEFORE · TAP TO USE" : `USUAL FOR ${(clientName ?? "").toUpperCase()}`}</Text>
          {list.map((s, i) => {
            const look = PRIORITY[s.priority as Priority];
            return (
              <Animated.View key={s.key} entering={FadeInDown.delay(i * 40).duration(220)}>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onPick(s);
                  }}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: color.sand200, borderLeftWidth: 3, borderLeftColor: DESKS[s.desk].kit.bg, backgroundColor: pressed ? color.forest50 : color.paper, borderRadius: 12 })}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{s.title}</Text>
                    <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                      {DESKS[s.desk].label}
                      {s.category ? ` · ${s.category}` : ""} · <Text style={{ fontFamily: font.uiSemibold, color: look?.tone ?? color.ink2 }}>{look?.label ?? s.priority}</Text>
                      {s.openHere ? <Text style={{ color: "#8a5a16" }}> · open now</Text> : s.sameClient ? " · theirs before" : ""}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ fontFamily: font.monoMedium, fontSize: 15, color: color.ink }}>{s.count}×</Text>
                    <Text style={{ fontFamily: font.ui, fontSize: 10.5, color: color.ink3 }}>logged</Text>
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
        </Animated.View>
      )}

      {dup && (
        <Animated.View entering={FadeInDown.duration(220)} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 12, borderWidth: 1, borderColor: "#e8c48a", backgroundColor: "#fdf6e9", borderRadius: 12 }}>
          <Icon name="Alert" size={18} color="#8a5a16" />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: "#6b4a12" }}>
              <Text style={{ fontFamily: font.uiBold }}>{clientName}</Text> already has <Text style={{ fontFamily: font.monoMedium }}>SNG-{dup.number}</Text> “{dup.title}” open. Add an update there instead?
            </Text>
            {ticketIdOf(dup.number) && (
              <Pressable onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: ticketIdOf(dup.number)! } })} hitSlop={6} style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: "#6b4a12", textDecorationLine: "underline" }}>Open SNG-{dup.number}</Text>
                <Icon name="ArrowRight" size={14} color="#6b4a12" />
              </Pressable>
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
}
