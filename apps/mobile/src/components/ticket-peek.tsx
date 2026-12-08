import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import Animated, { Easing, FadeIn, SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Square } from "@/components/person-select";
import { TicketShape } from "@/components/tickets";
import { Icon } from "@/components/ui";
import type { ChatPerson } from "@/lib/chat-core";
import { DESKS, isOn, PRIORITY, sla, SLA_COLOR, STATUS, type Ticket } from "@/lib/tickets";
import { color, font } from "@/lib/theme";

/*
 * Tickets mentioned in chat. In a message, each @SNG ticket also shows as a
 * small paper ticket under the text (the user asked for the ticket shape
 * here). Tapping it, or the code in the text, opens a sheet with the
 * essentials (desk, priority, status, SLA, client, team) and "View ticket".
 */

const span = (ms: number) => {
  const m = Math.max(0, Math.round(Math.abs(ms) / 60000));
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${m}m`;
};

/** A paper ticket under the message: desk colour, code, title. */
export function TicketStub({ t, onPress }: { t: Ticket; onPress: () => void }) {
  const [w, setW] = useState(0);
  const h = 40;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`SNG-${t.number}: ${t.title}. Show the ticket`} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={({ pressed }) => [{ height: h, minWidth: 200, maxWidth: 260, justifyContent: "center" }, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
      {w > 0 && <TicketShape width={w} height={h} fill={color.paper} notch={6} />}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 10 }}>
        <View style={{ width: 8, height: 8, backgroundColor: DESKS[t.desk].kit.bg, borderRadius: 2 }} />
        <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: color.ink }}>SNG-{t.number}</Text>
        {/* the stub's tear line */}
        <View style={{ width: 1, alignSelf: "stretch", marginVertical: 8, borderLeftWidth: 1, borderStyle: "dashed", borderColor: color.sand400 }} />
        <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>
          {t.title}
        </Text>
        <Icon name="ChevronRight" size={14} color={color.ink3} />
      </View>
    </Pressable>
  );
}

export function TicketPeek({ ticket, me, people, onClose, onOpen }: { ticket: Ticket | null; me: string; people: Map<string, ChatPerson>; onClose: () => void; onOpen: (t: Ticket) => void }) {
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticket) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ticket]);

  const t = ticket;
  const s = t ? sla(t, now) : null;
  const slaText = !t || !s ? "" : s.state === "met" ? "Closed · SLA met" : s.state === "missed" ? "Closed · SLA missed" : s.state === "paused" ? `Paused · ${span(s.msLeft)} left when it resumes` : s.state === "breached" ? `Breached ${span(s.msLeft)} ago` : `${span(s.msLeft)} left`;
  const desk = t ? DESKS[t.desk] : null;
  const team = t ? t.assignees.map((id) => people.get(id)).filter((p): p is ChatPerson => Boolean(p)) : [];
  const logged = t?.createdBy ? people.get(t.createdBy) : undefined;

  return (
    <Modal visible={Boolean(ticket)} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(10,33,28,0.45)" }} accessibilityLabel="Close">
        {t && desk && s && (
          <Animated.View entering={SlideInDown.duration(280).easing(Easing.out(Easing.cubic))} exiting={SlideOutDown.duration(180)}>
            <Pressable onPress={() => {}} style={{ backgroundColor: color.paper, paddingBottom: insets.bottom + 12, borderTopWidth: 4, borderTopColor: desk.kit.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
              <View style={{ alignSelf: "center", width: 36, height: 4, backgroundColor: color.sand300, marginTop: 8, borderRadius: 2 }} />
              <View style={{ paddingHorizontal: 18, paddingTop: 12, gap: 10 }}>
                {/* Desk · priority · status */}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: desk.kit.bg, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 }}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, color: desk.kit.fg }}>{desk.label}</Text>
                  </View>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, color: PRIORITY[t.priority].tone, borderWidth: 1, borderColor: PRIORITY[t.priority].tone, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7 }}>{PRIORITY[t.priority].label}</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink2, borderWidth: 1, borderColor: color.sand300, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7 }}>{STATUS[t.status]}</Text>
                  {isOn(t, me) && <Text style={{ fontFamily: font.monoMedium, fontSize: 10, color: color.forest700, borderWidth: 1, borderColor: color.forest700, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 7 }}>YOURS</Text>}
                </View>

                <View style={{ gap: 2 }}>
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 12.5, color: color.ink3 }}>SNG-{t.number}</Text>
                  <Text style={{ fontFamily: font.display, fontSize: 23, lineHeight: 28, color: color.ink }}>{t.title}</Text>
                  {(t.client || t.site) && <Text style={{ fontFamily: font.ui, fontSize: 14, color: color.ink2 }}>{[t.client, t.site].filter(Boolean).join(" · ")}</Text>}
                </View>

                {/* The SLA, live */}
                <Animated.View entering={FadeIn.duration(300)} style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: color.sand300, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 }}>
                  <View style={{ width: 10, height: 10, backgroundColor: SLA_COLOR[s.state], borderRadius: 3 }} />
                  <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 14.5, color: SLA_COLOR[s.state] }}>{slaText}</Text>
                  {t.status !== "done" && <Text style={{ fontFamily: font.mono, fontSize: 11.5, color: color.ink3 }}>due {new Date(t.slaDueAt).toTimeString().slice(0, 5)}</Text>}
                </Animated.View>
                {t.waitingOn && t.status !== "done" && <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>Waiting on {t.waitingOn}</Text>}

                {/* Who */}
                <View style={{ gap: 6 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 10.5, letterSpacing: 0.8, color: color.ink3 }}>ON IT</Text>
                  {team.length ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {team.map((p, i) => (
                        <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Square person={{ id: p.id, name: p.name, role: "user", title: p.title ?? null, management: false, joined: "" }} size={24} />
                          <Text style={{ fontFamily: i === 0 ? font.uiSemibold : font.ui, fontSize: 13.5, color: color.ink }}>{p.id === me ? "You" : p.name.split(" ")[0]}{i === 0 && team.length > 1 ? " (lead)" : ""}</Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink3 }}>Nobody yet</Text>
                  )}
                  {logged && <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>Logged by {logged.id === me ? "you" : logged.name}</Text>}
                </View>

                <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                  <Pressable onPress={onClose} style={({ pressed }) => [{ height: 48, paddingHorizontal: 18, justifyContent: "center", borderWidth: 1, borderColor: color.sand300, borderRadius: 12 }, pressed && { backgroundColor: color.sand100 }]}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink2 }}>Close</Text>
                  </Pressable>
                  <Pressable onPress={() => onOpen(t)} style={({ pressed }) => [{ flex: 1, height: 48, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 12 }, pressed && { opacity: 0.85 }]}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.paper }}>View ticket</Text>
                    <Icon name="ChevronRight" size={16} color={color.paper} />
                  </Pressable>
                </View>
              </View>
            </Pressable>
          </Animated.View>
        )}
      </Pressable>
    </Modal>
  );
}
