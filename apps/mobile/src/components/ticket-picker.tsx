import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { glass } from "@/components/glass";
import { Icon } from "@/components/ui";
import { pickTickets, type TicketLike } from "@/lib/chat-core";
import { DESKS, isOn, STATUS, type Ticket } from "@/lib/tickets";
import { color, font } from "@/lib/theme";

/*
 * "Mention a ticket" on the phone, the same as the console: the four that
 * matter most to you (yours first, most urgent first), then a search box
 * right above the message bar. Number (1036, SNG-1036) or words from the
 * title or client; closed tickets turn up in a search too.
 */

export const ticketLike = (me: string) => (t: Ticket): TicketLike => ({
  number: t.number,
  title: t.title,
  client: t.client,
  open: t.status !== "done",
  mine: isOn(t, me) || t.createdBy === me,
  dueMs: new Date(t.slaDueAt).getTime(),
});

export function TicketLine({ t, me }: { t: Ticket; me: string }) {
  const mine = isOn(t, me) || t.createdBy === me;
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 9 }}>
      <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: DESKS[t.desk].kit.bg }} />
      <Text style={{ fontFamily: font.monoMedium, fontSize: 12.5, color: color.ink }}>SNG-{t.number}</Text>
      <View style={{ flex: 1, paddingVertical: 6 }}>
        <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 18, color: color.ink2 }}>
          {t.title}
        </Text>
        <Text style={{ fontFamily: font.ui, fontSize: 11.5, lineHeight: 15, color: color.ink3 }}>
          {[t.client, t.status === "done" ? "Closed" : STATUS[t.status], mine && t.status !== "done" ? "Yours" : null].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </View>
  );
}

export function TicketPicker({ tickets, me, onPick, onClose }: { tickets: Ticket[]; me: string; onPick: (t: Ticket) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const see = useMemo(() => ticketLike(me), [me]);
  const found = useMemo(() => pickTickets(tickets, q, see, q.trim() ? 6 : 4), [tickets, q, see]);
  return (
    <Animated.View entering={FadeInDown.duration(180)} style={[glass, { marginHorizontal: 10, marginBottom: 6, borderRadius: 20, overflow: "hidden", backgroundColor: "rgba(255,253,249,0.94)" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "rgba(16,36,31,0.07)" }}>
        <Icon name="Hash" size={15} color={color.forest700} />
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, letterSpacing: 0.7, color: color.ink }}>MENTION A TICKET</Text>
        <Text style={{ flex: 1, textAlign: "right", fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>{q.trim() ? `${found.length || "No"} match${found.length === 1 ? "" : "es"}` : "Yours first"}</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
          <Icon name="Close" size={15} color={color.ink3} />
        </Pressable>
      </View>
      {found.map((t) => (
        <Pressable key={t.id} onPress={() => onPick(t)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: "rgba(16,36,31,0.07)" }, pressed && { backgroundColor: color.forest50 }]}>
          <TicketLine t={t} me={me} />
        </Pressable>
      ))}
      {!found.length && (
        <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink3, paddingHorizontal: 12, paddingVertical: 12 }}>
          {q.trim() ? `No ticket matches “${q.trim()}”. Try the number, or another word.` : "No open tickets right now. Search to find a closed one."}
        </Text>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, backgroundColor: "rgba(246,241,231,0.9)", borderRadius: 12 }}>
        <Icon name="Search" size={16} color={color.forest700} />
        <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Search SNG number, title or client" placeholderTextColor="#9aa39f" returnKeyType="done" onSubmitEditing={() => found[0] && onPick(found[0])} style={{ flex: 1, height: 44, fontFamily: font.ui, fontSize: 15, color: color.ink }} />
      </View>
    </Animated.View>
  );
}
