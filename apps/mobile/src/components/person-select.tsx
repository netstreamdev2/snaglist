import * as Haptics from "@/lib/haptics";
import { Image } from "expo-image";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition, SlideInDown, SlideOutDown, ZoomIn, ZoomOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAvatar } from "@/lib/avatars";
import type { Person } from "@/lib/data";
import { kitFor } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import type { Desk } from "@/lib/tickets";
import { Button, Icon } from "./ui";
import { frostedPaper, glassBackdrop } from "@/components/glass";

/** Whose job a desk usually is, by job title. */
const FITS: Record<Desk, RegExp> = {
  support: /support|service desk|help ?desk/i,
  field: /technician|field/i,
  dev: /develop|programmer/i,
};
const MAX_TEAM = 12;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const first = (p: Person | undefined) => p?.name.split(" ")[0] ?? "Someone";

/**
 * A person's square in their kit (or a dashed empty one). With a profile
 * photo: the photo inside a kit-coloured frame with the second kit as a
 * slanted wedge over the top-right corner, so colour still says who it is
 * (the same as the console's Avatar). Initials if the photo can't load.
 */
export function Square({ person, size = 40, ring }: { person: Person | null | undefined; size?: number; ring?: string }) {
  const photo = useAvatar(person?.id);
  const [broken, setBroken] = useState<string | null>(null);
  if (!person) {
    return (
      <View style={{ width: size, height: size, borderRadius: size * 0.3, borderWidth: 1, borderStyle: "dashed", borderColor: color.sand500, backgroundColor: color.sand100, alignItems: "center", justifyContent: "center" }}>
        <Icon name="People" size={size * 0.5} color={color.sand700} />
      </View>
    );
  }
  const kit = kitFor(person.id);
  if (photo && broken !== photo.cacheKey) {
    const frame = Math.max(2, Math.round(size * 0.075));
    const wedge = Math.round(size * 0.46);
    return (
      <View accessibilityLabel={person.name} style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: kit.bg, padding: frame, overflow: "hidden", borderWidth: ring ? 2 : 0, borderColor: ring }}>
        <Image source={photo} cachePolicy="disk" recyclingKey={photo.cacheKey} transition={160} contentFit="cover" onError={() => setBroken(photo.cacheKey)} style={{ flex: 1, borderRadius: Math.max(2, size * 0.3 - frame), backgroundColor: kit.away }} />
        <View style={{ position: "absolute", top: -wedge * 0.62, right: -wedge * 0.62, width: wedge, height: wedge, backgroundColor: kit.away, borderWidth: Math.max(1, frame * 0.6), borderColor: kit.bg, transform: [{ rotate: "-18deg" }, { skewX: "-18deg" }] }} />
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: ring ? 2 : 0, borderColor: ring }}>
      <View style={{ position: "absolute", top: -size * 0.35, right: -size * 0.45, width: size, height: size * 0.7, backgroundColor: kit.away, transform: [{ rotate: "-18deg" }] }} />
      <Text style={{ fontFamily: font.uiBlack, fontSize: size * 0.38, color: kit.fg }}>{initials(person.name)}</Text>
    </View>
  );
}

/** Overlapping squares for a team, lead first. */
export function TeamStack({ people, size = 30, max = 4 }: { people: Person[]; size?: number; max?: number }) {
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <View style={{ flexDirection: "row" }}>
      {shown.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i ? -size * 0.28 : 0, zIndex: max - i }}>
          <Square person={p} size={size} ring={color.paper} />
        </View>
      ))}
      {more > 0 && (
        <View style={{ marginLeft: -size * 0.28, width: size, height: size, borderRadius: size * 0.3, backgroundColor: color.forest950, borderWidth: 2, borderColor: color.paper, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: size * 0.32, color: color.paper }}>+{more}</Text>
        </View>
      )}
    </View>
  );
}

/** Workload as five little squares (filled = open tickets). */
function Load({ n }: { n: number }) {
  const tone = n >= 4 ? color.breach : n >= 3 ? color.risk : color.ok;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      {Array.from({ length: 5 }, (_, i) => (
        <View key={i} style={{ width: 7, height: 7, backgroundColor: i < n ? tone : "transparent", borderWidth: 1, borderColor: i < n ? tone : color.sand400, borderRadius: 2 }} />
      ))}
      <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, color: tone, marginLeft: 5 }}>{n === 0 ? "FREE" : `${n} OPEN`}</Text>
    </View>
  );
}

/**
 * Who's on it: a field that opens a searchable sheet where you tick as
 * many people as the job needs. The first one picked leads (admins can
 * tap anyone in the strip to make them lead). The best fit for the desk
 * (least busy with a matching title) is marked Suggested. Admins pick
 * anyone; everyone else can only put themselves on it (the database
 * enforces the same).
 */
export function PersonSelect({
  people,
  load,
  desk,
  value,
  lead,
  onChange,
  me,
  isAdmin,
  disabled,
}: {
  people: Person[];
  load: Map<string, number>;
  desk: Desk;
  value: string[];
  lead: string | null;
  onChange: (team: string[], lead: string | null) => void;
  me: string;
  isAdmin: boolean;
  disabled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const [draftLead, setDraftLead] = useState<string | null>(null);

  const byId = new Map(people.map((p) => [p.id, p]));
  const choices = isAdmin ? people : people.filter((p) => p.id === me);
  const fitting = choices.filter((p) => FITS[desk].test(p.title ?? ""));
  const suggested = (fitting.length ? fitting : choices).reduce<Person | null>((best, p) => (!best || (load.get(p.id) ?? 0) < (load.get(best.id) ?? 0) ? p : best), null);
  const team = [...value].sort((a, b) => (a === lead ? -1 : b === lead ? 1 : 0)).map((id) => byId.get(id)).filter((p): p is Person => Boolean(p));

  const q = query.trim().toLowerCase();
  const rows = choices
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.title ?? "").toLowerCase().includes(q))
    .sort((a, b) => (a.id === suggested?.id ? -1 : b.id === suggested?.id ? 1 : (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.name.localeCompare(b.name)));

  function openSheet() {
    void Haptics.selectionAsync();
    setDraft(value);
    setDraftLead(lead ?? value[0] ?? null);
    setQuery("");
    setOpen(true);
  }
  function toggle(id: string) {
    void Haptics.selectionAsync();
    const next = draft.includes(id) ? draft.filter((x) => x !== id) : draft.length >= MAX_TEAM ? draft : [...draft, id];
    setDraft(next);
    setDraftLead((l) => (l && next.includes(l) ? l : (next[0] ?? null)));
  }
  function apply() {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onChange(draft, draft.length ? (draftLead && draft.includes(draftLead) ? draftLead : draft[0]!) : null);
    setOpen(false);
  }

  const draftPeople = draft.map((id) => byId.get(id)).filter((p): p is Person => Boolean(p));
  const leadPerson = lead ? byId.get(lead) : team[0];

  return (
    <>
      {/* The field */}
      <Pressable
        disabled={disabled}
        onPress={openSheet}
        accessibilityRole="button"
        accessibilityLabel={`Who's on it: ${team.length ? team.map((p) => p.name).join(", ") : isAdmin ? "nobody yet" : "an admin assigns it"}. Change`}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 10, borderWidth: 1, ...frostedPaper, borderRadius: 16 }, pressed && { backgroundColor: color.sand50 }, disabled && { opacity: 0.6 }]}
      >
        <Animated.View key={value.join(",") || "none"} entering={ZoomIn.duration(200)}>
          {team.length ? <TeamStack people={team} size={40} max={3} /> : <Square person={null} size={44} />}
        </Animated.View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 15.5, color: color.ink }}>
            {team.length === 0 ? (isAdmin ? "Nobody yet" : "An admin assigns it") : team.length === 1 ? (team[0]!.id === me ? `${team[0]!.name} (you)` : team[0]!.name) : team.map(first).join(", ")}
          </Text>
          {team.length > 1 ? (
            <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
              {first(leadPerson)} leads · {team.length} people
            </Text>
          ) : team.length === 1 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ flexShrink: 1, fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                {team[0]!.title ?? "No title"}
              </Text>
              <Load n={load.get(team[0]!.id) ?? 0} />
            </View>
          ) : (
            <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
              {isAdmin ? "Tap to choose one or more people" : "Or put yourself on it"}
            </Text>
          )}
        </View>
        <View style={{ transform: [{ rotate: "90deg" }] }}>
          <Icon name="ChevronRight" size={18} color={color.ink3} />
        </View>
      </Pressable>

      {/* The sheet */}
      <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.5)" }}>
            <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel="Close" />
          </Animated.View>
          <View style={{ flex: 1, justifyContent: "flex-end" }} pointerEvents="box-none">
            <Animated.View
              entering={SlideInDown.duration(300).easing(Easing.out(Easing.cubic))}
              exiting={SlideOutDown.duration(200)}
              style={{ maxHeight: "86%", ...glassBackdrop, paddingBottom: insets.bottom, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>
                <Text style={{ flex: 1, fontFamily: font.display, fontSize: 22, color: color.ink }}>
                  Who&apos;s <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>on it?</Text>
                </Text>
                <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Close" style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 1, ...frostedPaper, borderRadius: 12 }}>
                  <Icon name="Close" size={16} color={color.ink} />
                </Pressable>
              </View>

              <View style={{ marginHorizontal: 16, flexDirection: "row", alignItems: "center", height: 48, borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, borderRadius: 12, overflow: "hidden" }}>
                <View style={{ width: 42, alignItems: "center" }}>
                  <Icon name="Search" size={18} color={color.forest700} />
                </View>
                <TextInput
                  autoFocus={isAdmin}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={isAdmin ? `Search ${choices.length} people by name or title` : "Search"}
                  placeholderTextColor="#9aa39f"
                  autoCorrect={false}
                  style={{ flex: 1, fontFamily: font.ui, fontSize: 16, color: color.ink }}
                />
                {query ? (
                  <Pressable onPress={() => setQuery("")} hitSlop={8} style={{ paddingHorizontal: 12 }}>
                    <Icon name="Close" size={15} color={color.ink3} />
                  </Pressable>
                ) : null}
              </View>

              {/* The team so far: lead first; tap someone to make them lead */}
              {draftPeople.length > 0 && (
                <Animated.View entering={FadeInDown.duration(200)} layout={LinearTransition.duration(200)}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 12 }}>
                    {[...draftPeople]
                      .sort((a, b) => (a.id === draftLead ? -1 : b.id === draftLead ? 1 : 0))
                      .map((p) => {
                        const isLead = p.id === draftLead;
                        return (
                          <Animated.View key={p.id} entering={ZoomIn.duration(180)} exiting={ZoomOut.duration(140)} layout={LinearTransition.duration(200)}>
                            <Pressable
                              disabled={!isAdmin || isLead}
                              onPress={() => {
                                void Haptics.selectionAsync();
                                setDraftLead(p.id);
                              }}
                              accessibilityLabel={isLead ? `${p.name}, lead` : `Make ${p.name} the lead`}
                              style={{ alignItems: "center", width: 58, gap: 4 }}
                            >
                              <Square person={p} size={44} ring={isLead ? color.forest950 : undefined} />
                              <Text style={{ fontFamily: font.uiSemibold, fontSize: 11, color: color.ink }}>
                                {p.id === me ? "Me" : first(p)}
                              </Text>
                              <View style={{ height: 15, paddingHorizontal: 4, justifyContent: "center", backgroundColor: isLead ? color.forest950 : "transparent", borderRadius: 5 }}>
                                <Text style={{ fontFamily: font.monoMedium, fontSize: 8, letterSpacing: 0.6, color: isLead ? color.paper : color.ink3 }}>{isLead ? "LEAD" : isAdmin ? "TAP: LEAD" : ""}</Text>
                              </View>
                            </Pressable>
                          </Animated.View>
                        );
                      })}
                  </ScrollView>
                </Animated.View>
              )}

              <FlatList
                data={rows}
                keyExtractor={(p) => p.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 16, paddingTop: 10, gap: 6 }}
                ListEmptyComponent={<Text style={{ fontFamily: font.ui, fontSize: 14, color: color.ink3, textAlign: "center", padding: 20 }}>Nobody matches &ldquo;{query}&rdquo;.</Text>}
                renderItem={({ item: p, index }) => {
                  const on = draft.includes(p.id);
                  const isSuggested = p.id === suggested?.id && isAdmin;
                  return (
                    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).duration(220)}>
                      <Pressable
                        onPress={() => toggle(p.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 10, borderWidth: on ? 2 : 1, borderColor: on ? color.forest700 : isSuggested ? color.forest300 : color.sand300, backgroundColor: on ? color.forest50 : color.paper, borderRadius: 16 }, pressed && { backgroundColor: color.sand100 }]}
                      >
                        <Square person={p} size={40} />
                        <View style={{ flex: 1, gap: 3 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Text style={{ flexShrink: 1, fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>
                              {p.id === me ? `${p.name} (you)` : p.name}
                            </Text>
                            {isSuggested && (
                              <View style={{ paddingHorizontal: 5, height: 17, justifyContent: "center", backgroundColor: color.forest700, borderRadius: 5 }}>
                                <Text style={{ fontFamily: font.monoMedium, fontSize: 8, letterSpacing: 0.6, color: color.paper }}>SUGGESTED</Text>
                              </View>
                            )}
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Text style={{ flexShrink: 1, fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                              {p.title ?? "No title"}
                            </Text>
                            <Load n={load.get(p.id) ?? 0} />
                          </View>
                        </View>
                        {/* A sharp tick box */}
                        <View style={{ width: 26, height: 26, borderWidth: 2, borderColor: on ? color.forest700 : color.sand400, backgroundColor: on ? color.forest700 : color.paper, alignItems: "center", justifyContent: "center", borderRadius: 8 }}>
                          {on && (
                            <Animated.View entering={ZoomIn.duration(160)}>
                              <Icon name="Check" size={15} color={color.paper} strokeWidth={2.6} />
                            </Animated.View>
                          )}
                        </View>
                      </Pressable>
                    </Animated.View>
                  );
                }}
              />

              <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, borderTopWidth: 1, borderTopColor: color.sand300 }}>
                <Button
                  label={draft.length === 0 ? (isAdmin ? "Leave it unassigned" : "Leave it for an admin") : draft.length === 1 ? `Put ${draft[0] === me ? "me" : first(byId.get(draft[0]!))} on it` : `Put ${draft.length} people on it`}
                  icon="Check"
                  onPress={apply}
                />
              </View>
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
