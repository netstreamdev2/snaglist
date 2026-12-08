import * as Haptics from "@/lib/haptics";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, SlideInDown, SlideOutDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KITS, type Kit } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import { code, DESKS, PRIORITY, STATUS, type Ticket } from "@/lib/tickets";
import { SlaChip, useNow } from "./tickets";
import { Icon, type IconName } from "./ui";
import { frostedPaper, glassBackdrop } from "@/components/glass";

/* ── What it's for: coloured tiles ─────────────────────────── */

/** Each purpose keeps one kit, so it reads the same on every trip, list and export. */
export const PURPOSE_LOOK: Record<string, { icon: IconName; kit: Kit; hint: string }> = {
  "Site visit": { icon: "Building", kit: KITS[0]!, hint: "Work at a client's site" },
  "Call-out": { icon: "Alert", kit: KITS[5]!, hint: "Something's down, go now" },
  "Supplier run": { icon: "Van", kit: KITS[8]!, hint: "Parts, stock, a vendor" },
  Collection: { icon: "Box", kit: KITS[6]!, hint: "Fetch or drop off kit" },
  Other: { icon: "Navigate", kit: KITS[10]!, hint: "Anything else for work" },
};
export const PURPOSES = Object.keys(PURPOSE_LOOK);

export function PurposeGrid({ value, onChange }: { value: string; onChange: (p: string) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityRole="radiogroup">
      {PURPOSES.map((p, i) => {
        const on = value === p;
        const { icon, kit, hint } = PURPOSE_LOOK[p]!;
        const wide = i === PURPOSES.length - 1 && PURPOSES.length % 2 === 1;
        return (
          <Animated.View key={p} entering={FadeInDown.delay(i * 35).duration(260)} style={{ width: wide ? "100%" : "49%", flexGrow: 1 }}>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onChange(p);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${p}: ${hint}`}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 58, borderWidth: 1, borderColor: on ? kit.bg : color.sand300, backgroundColor: on ? kit.bg : color.paper, overflow: "hidden", borderRadius: 16 }, pressed && !on && { backgroundColor: color.sand100 }]}
            >
              <View style={{ width: 46, alignSelf: "stretch", alignItems: "center", justifyContent: "center", backgroundColor: on ? kit.away : kit.bg }}>
                <Animated.View key={String(on)} entering={on ? ZoomIn.duration(240) : undefined}>
                  <Icon name={icon} size={20} color={kit.fg} />
                </Animated.View>
              </View>
              <View style={{ flex: 1, paddingHorizontal: 10, gap: 1 }}>
                <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: on ? kit.fg : color.ink }}>
                  {p}
                </Text>
                <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: on ? kit.sub : color.ink3 }}>
                  {hint}
                </Text>
              </View>
              {/* The kit's slanted second colour, only on the chosen one */}
              {on && <View style={{ position: "absolute", right: -18, top: -20, width: 44, height: 44, backgroundColor: kit.away, transform: [{ rotate: "-18deg" }] }} />}
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

/* ── For which ticket: a searchable sheet ─────────────────── */

function TicketCard({ t, now, on, compact }: { t: Ticket; now: number; on?: boolean; compact?: boolean }) {
  const desk = DESKS[t.desk].kit;
  const pr = PRIORITY[t.priority];
  return (
    <View style={{ flexDirection: "row", flex: 1, alignItems: "stretch" }}>
      {/* The desk's colour down the side */}
      <View style={{ width: 6, backgroundColor: desk.bg }} />
      <View style={{ flex: 1, paddingHorizontal: 10, paddingVertical: compact ? 8 : 9, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: on ? color.forest800 : color.ink }}>{code(t.number)}</Text>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.6, color: pr.tone }}>{pr.label.toUpperCase()}</Text>
          <View style={{ flex: 1 }} />
          <SlaChip ticket={t} now={now} />
        </View>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>
          {t.title}
        </Text>
        <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
          {[t.client, t.site, STATUS[t.status]].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </View>
  );
}

/**
 * Which ticket the trip is for: a field showing the chosen ticket as a
 * card (desk colour, priority, live SLA), opening a searchable sheet with
 * your tickets first, then the workspace's other open ones.
 */
export function TicketSelect({ tickets, mine, value, onChange }: { tickets: Ticket[]; mine: Set<string>; value: string | null; onChange: (t: Ticket | null) => void }) {
  const insets = useSafeAreaInsets();
  const now = useNow(1000);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = tickets.find((t) => t.id === value) ?? null;

  const q = query.trim().toLowerCase();
  const rows = tickets
    .filter((t) => !q || code(t.number).toLowerCase().includes(q) || t.title.toLowerCase().includes(q) || (t.client ?? "").toLowerCase().includes(q) || (t.site ?? "").toLowerCase().includes(q))
    .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || new Date(a.slaDueAt).getTime() - new Date(b.slaDueAt).getTime());
  const firstOther = rows.findIndex((t) => !mine.has(t.id));

  const choose = (t: Ticket | null) => {
    void Haptics.selectionAsync();
    onChange(t);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          setQuery("");
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={chosen ? `Ticket ${code(chosen.number)}, ${chosen.title}. Change` : "Not for a ticket. Choose one"}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 64, borderWidth: chosen ? 2 : 1, borderStyle: chosen ? "solid" : "dashed", borderColor: chosen ? color.forest700 : color.sand500, backgroundColor: chosen ? color.paper : color.sand100, borderRadius: 16, overflow: "hidden" }, pressed && { opacity: 0.9 }]}
      >
        {chosen ? (
          <Animated.View key={chosen.id} entering={FadeIn.duration(200)} style={{ flex: 1, flexDirection: "row" }}>
            <TicketCard t={chosen} now={now} on />
          </Animated.View>
        ) : (
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12 }}>
            <View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", ...frostedPaper, borderWidth: 1, borderRadius: 13 }}>
              <Icon name="Ticket" size={20} color={color.forest700} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>Not for a ticket</Text>
              <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>{tickets.length ? `Tap to pick one of ${tickets.length} open tickets` : "No open tickets right now"}</Text>
            </View>
          </View>
        )}
        <View style={{ paddingHorizontal: 10, transform: [{ rotate: "90deg" }] }}>
          <Icon name="ChevronRight" size={18} color={color.ink3} />
        </View>
      </Pressable>

      <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.5)" }}>
            <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel="Close" />
          </Animated.View>
          <View style={{ flex: 1, justifyContent: "flex-end" }} pointerEvents="box-none">
            <Animated.View entering={SlideInDown.duration(300).easing(Easing.out(Easing.cubic))} exiting={SlideOutDown.duration(200)} style={{ maxHeight: "86%", ...glassBackdrop, paddingBottom: insets.bottom, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
              <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>
                <Text style={{ flex: 1, fontFamily: font.display, fontSize: 22, color: color.ink }}>
                  Which <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>ticket?</Text>
                </Text>
                <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Close" style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 1, ...frostedPaper, borderRadius: 12 }}>
                  <Icon name="Close" size={16} color={color.ink} />
                </Pressable>
              </View>

              <View style={{ marginHorizontal: 16, flexDirection: "row", alignItems: "center", height: 48, borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, borderRadius: 12, overflow: "hidden" }}>
                <View style={{ width: 42, alignItems: "center" }}>
                  <Icon name="Search" size={18} color={color.forest700} />
                </View>
                <TextInput value={query} onChangeText={setQuery} placeholder="Search SNG number, title or client" placeholderTextColor="#9aa39f" autoCorrect={false} style={{ flex: 1, fontFamily: font.ui, fontSize: 16, color: color.ink }} />
                {query ? (
                  <Pressable onPress={() => setQuery("")} hitSlop={8} style={{ paddingHorizontal: 12 }}>
                    <Icon name="Close" size={15} color={color.ink3} />
                  </Pressable>
                ) : null}
              </View>

              <FlatList
                data={rows}
                keyExtractor={(t) => t.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 16, paddingTop: 10, gap: 6 }}
                ListHeaderComponent={
                  <Pressable onPress={() => choose(null)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, marginBottom: 6, borderWidth: value === null ? 2 : 1, borderStyle: "dashed", borderColor: value === null ? color.forest700 : color.sand500, backgroundColor: color.sand100, borderRadius: 12 }, pressed && { opacity: 0.85 }]}>
                    <Icon name="Navigate" size={18} color={color.forest700} />
                    <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>Not for a ticket</Text>
                    {value === null && <Icon name="Check" size={16} color={color.forest700} strokeWidth={2.4} />}
                  </Pressable>
                }
                ListEmptyComponent={<Text style={{ fontFamily: font.ui, fontSize: 14, color: color.ink3, textAlign: "center", padding: 20 }}>{q ? `No open ticket matches “${query}”.` : "No open tickets."}</Text>}
                renderItem={({ item: t, index }) => {
                  const on = t.id === value;
                  return (
                    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).duration(220)}>
                      {(index === 0 || index === firstOther) && (
                        <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.1, color: color.ink3, marginTop: index ? 8 : 0, marginBottom: 6 }}>{mine.has(t.id) ? "YOURS" : "OTHER OPEN TICKETS"}</Text>
                      )}
                      <Pressable onPress={() => choose(t)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={({ pressed }) => [{ flexDirection: "row", borderWidth: on ? 2 : 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest50 : color.paper, borderRadius: 16, overflow: "hidden" }, pressed && { backgroundColor: color.sand100 }]}>
                        <TicketCard t={t} now={now} on={on} />
                      </Pressable>
                    </Animated.View>
                  );
                }}
              />
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
