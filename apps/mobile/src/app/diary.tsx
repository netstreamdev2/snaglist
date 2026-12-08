import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { frostedPaper, glassBackdrop, glassInset } from "@/components/glass";
import { useNow } from "@/components/tickets";
import { nextQuarter, TimePick } from "@/components/time-pick";
import { Avatar, Icon, ScreenHeader, T } from "@/components/ui";
import { loadDirectory, loadTickets, type Person } from "@/lib/data";
import { addDays, dayLabel, dayStart, dayWord, deleteDiaryEntry, DIARY_KINDS, loadDiary, REMIND_CHOICES, saveDiaryEntry, sameDay, timeSpan, weekStart, clockOf, type DiaryEntry, type DiaryInput, type DiaryKind } from "@/lib/diary";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { goBack } from "@/lib/nav";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { code, isOpen, type Ticket } from "@/lib/tickets";

/*
 * The diary (2026-12-08), one of the PA tools. Everyone sees their own
 * diary here (an admin, the PA, may keep it for them: the CEO's meetings);
 * admins add entries for themselves or for anyone in the workspace, with a
 * reminder pushed to that person's phone. Your tickets falling due that day
 * are drawn in too (not stored). Calm: fades only. Names and titles wrap.
 */

const kindHue = (k: DiaryKind) => DIARY_KINDS.find((x) => x.key === k)?.hue ?? color.ink3;
const first = (p: Person | undefined) => p?.name.split(" ")[0] ?? "Someone";

export default function DiaryScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const now = useNow(60_000);
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";
  const isAdmin = viewer?.role === "admin";
  const [day, setDay] = useState(() => dayStart(now));
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [editing, setEditing] = useState<DiaryEntry | "new" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const week = weekStart(day);

  const load = useCallback(async () => {
    if (!orgId) return;
    // Two weeks either side of the week shown: stepping a week back or on is instant.
    const [e, p, t] = await Promise.all([loadDiary(supabase, orgId, addDays(week, -14), addDays(week, 21)), loadDirectory(orgId), loadTickets(orgId)]);
    setEntries(e);
    setPeople(p);
    setTickets(t);
  }, [orgId, week]);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    void Promise.all([loadDiary(supabase, orgId, addDays(week, -14), addDays(week, 21)), loadDirectory(orgId), loadTickets(orgId)]).then(([e, p, t]) => {
      if (!alive) return;
      setEntries(e);
      setPeople(p);
      setTickets(t);
    });
    return () => {
      alive = false;
    };
  }, [orgId, week]);

  useEffect(() => {
    if (!orgId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(topic(`diary:${orgId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events", filter: `org_id=eq.${orgId}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void load(), 250);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [orgId, load]);

  const mineDue = useMemo(() => tickets.filter((t) => isOpen(t) && t.slaDueAt && !t.slaPausedAt && (t.assignees.includes(me) || t.assignee === me)), [tickets, me]);
  const onDay = (entries ?? []).filter((e) => sameDay(e.startsAtMs, day)).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAtMs - b.startsAtMs);
  const dueOnDay = mineDue.filter((t) => sameDay(Date.parse(t.slaDueAt), day)).sort((a, b) => Date.parse(a.slaDueAt) - Date.parse(b.slaDueAt));
  const busy = (d: number) => (entries ?? []).some((e) => sameDay(e.startsAtMs, d)) || mineDue.some((t) => sameDay(Date.parse(t.slaDueAt), d));

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Diary" title={dayWord(day, now)} onBack={() => goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {/* The week: tap a day; arrows step a week */}
        <View style={[frostedPaper, { borderRadius: 22, padding: 10, gap: 8 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Pressable onPress={() => setDay(addDays(day, -7))} accessibilityRole="button" accessibilityLabel="Previous week" hitSlop={8} style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", transform: [{ rotate: "180deg" }] }}>
              <Icon name="ChevronRight" size={18} color={color.ink2} />
            </Pressable>
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>
              {dayLabel(week)} – {dayLabel(addDays(week, 6))}
            </Text>
            <Pressable onPress={() => setDay(addDays(day, 7))} accessibilityRole="button" accessibilityLabel="Next week" hitSlop={8} style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" }}>
              <Icon name="ChevronRight" size={18} color={color.ink2} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => {
              const on = d === day;
              const today = sameDay(d, now);
              const date = new Date(d);
              return (
                <Pressable
                  key={d}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setDay(d);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={dayLabel(d)}
                  style={{ flex: 1, alignItems: "center", gap: 3, paddingVertical: 8, borderRadius: 14, backgroundColor: on ? color.forest700 : "transparent" }}
                >
                  <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: on ? "rgba(255,253,249,0.8)" : color.ink3 }}>{["M", "T", "W", "T", "F", "S", "S"][(date.getDay() + 6) % 7]}</Text>
                  <Text style={{ fontFamily: font.uiBold, fontSize: 16, color: on ? color.paper : today ? color.forest700 : color.ink }}>{date.getDate()}</Text>
                  <View style={{ width: 5, height: 5, borderRadius: 2, backgroundColor: busy(d) ? (on ? color.paper : color.forest700) : "transparent" }} />
                </Pressable>
              );
            })}
          </View>
        </View>
        {entries === null ? (
          <View style={[frostedPaper, { height: 80, borderRadius: 20 }]} />
        ) : onDay.length === 0 && dueOnDay.length === 0 ? (
          <Animated.View entering={FadeIn.duration(200)} style={[frostedPaper, { borderRadius: 20, padding: 18, alignItems: "center", gap: 6 }]}>
            <Icon name="Timer" size={24} color={color.forest700} />
            <Text style={{ fontFamily: font.display, fontSize: 19, color: color.ink }}>Nothing in the diary.</Text>
            <T v="small" style={{ textAlign: "center" }}>
              {isAdmin ? "Add a meeting, a call or a deadline: for yourself, or for someone whose diary you keep." : "When an admin adds something for you, it shows here and your phone reminds you."}
            </T>
          </Animated.View>
        ) : (
          <View style={{ gap: 8 }}>
            {onDay.map((e, i) => {
              const hue = kindHue(e.kind);
              const forOther = e.forUser !== me;
              const keptBy = e.createdBy && e.createdBy !== me ? people.get(e.createdBy) : undefined;
              const canEdit = isAdmin && e.createdBy === me;
              return (
                <Animated.View key={e.id} entering={FadeInDown.delay(Math.min(i, 6) * 40).duration(260)}>
                  <Pressable
                    disabled={!canEdit}
                    onPress={() => setEditing(e)}
                    accessibilityRole={canEdit ? "button" : undefined}
                    style={({ pressed }) => [frostedPaper, { borderRadius: 20, padding: 14, flexDirection: "row", gap: 12, opacity: pressed ? 0.9 : 1 }]}
                  >
                    <View style={{ width: 4, borderRadius: 2, backgroundColor: hue }} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                        <Text style={{ fontFamily: font.monoMedium, fontSize: 12.5, color: color.ink }}>{timeSpan(e)}</Text>
                        <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: `${hue}1f` }}>
                          <Text style={{ fontFamily: font.uiBold, fontSize: 10.5, color: hue }}>{DIARY_KINDS.find((k) => k.key === e.kind)?.label}</Text>
                        </View>
                        {e.remindMinutes !== null && <Icon name="Bell" size={13} color={color.forest700} />}
                      </View>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 16, lineHeight: 21, color: color.ink }}>{e.title}</Text>
                      {e.location ? <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink2 }}>{e.location}</Text> : null}
                      {e.notes ? <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>{e.notes}</Text> : null}
                      {(forOther || keptBy) && (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                          <Avatar name={(forOther ? people.get(e.forUser) : keptBy)?.name ?? "?"} kit={kitFor(forOther ? e.forUser : (keptBy?.id ?? ""))} size={18} />
                          <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>{forOther ? `In ${first(people.get(e.forUser))}'s diary` : `Added by ${first(keptBy)}`}</Text>
                        </View>
                      )}
                    </View>
                  </Pressable>
                </Animated.View>
              );
            })}
            {dueOnDay.map((t) => (
              <Pressable key={t.id} onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: t.id } })} accessibilityRole="button" style={({ pressed }) => [glassInset, { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? 0.85 : 1 }]}>
                <Icon name="Ticket" size={16} color={color.ink3} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 18, color: color.ink2 }}>
                    <Text style={{ fontFamily: font.monoMedium }}>{code(t.number)}</Text> {t.title}
                  </Text>
                  <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>SLA due {clockOf(Date.parse(t.slaDueAt))}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {isAdmin && (
        <Pressable
          onPress={() => setEditing("new")}
          accessibilityRole="button"
          accessibilityLabel="Add to the diary"
          style={({ pressed }) => ({ position: "absolute", right: 18, bottom: insets.bottom + 18, height: 52, paddingHorizontal: 18, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #4e7d70 0%, #1a4f43 60%)", boxShadow: "0px 14px 26px -12px rgba(26,79,67,0.9)", opacity: pressed ? 0.9 : 1 })}
        >
          <Icon name="Plus" size={18} color={color.paper} strokeWidth={2.2} />
          <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>Add</Text>
        </Pressable>
      )}

      {editing && orgId && (
        <EntrySheet
          key={editing === "new" ? "new" : editing.id}
          orgId={orgId}
          me={me}
          people={[...people.values()]}
          entry={editing === "new" ? null : editing}
          day={day}
          now={now}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </View>
  );
}

function Chip({ label, on, onPress, tone = color.forest700 }: { label: string; on: boolean; onPress: () => void; tone?: string }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={({ pressed }) => ({ paddingHorizontal: 12, minHeight: 38, justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: on ? tone : "rgba(16,36,31,0.12)", backgroundColor: on ? tone : pressed ? color.sand100 : "rgba(255,255,255,0.8)" })}
    >
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: on ? color.paper : color.ink }}>{label}</Text>
    </Pressable>
  );
}

function EntrySheet({ orgId, me, people, entry, day, now, onClose, onSaved }: { orgId: string; me: string; people: Person[]; entry: DiaryEntry | null; day: number; now: number; onClose: () => void; onSaved: () => void }) {
  const insets = useSafeAreaInsets();
  const start0 = entry?.startsAtMs ?? (sameDay(day, now) ? nextQuarter(now) : day + 9 * 3600_000);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [kind, setKind] = useState<DiaryKind>(entry?.kind ?? "meeting");
  const [forUser, setForUser] = useState(entry?.forUser ?? me);
  const [startMs, setStartMs] = useState(start0);
  const [lengthMin, setLengthMin] = useState<number | null>(entry ? (entry.endsAtMs ? Math.round((entry.endsAtMs - entry.startsAtMs) / 60000) : null) : 60);
  const [allDay, setAllDay] = useState(entry?.allDay ?? false);
  const [location, setLocation] = useState(entry?.location ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [remind, setRemind] = useState<number | null>(entry ? entry.remindMinutes : 10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const everyone = [...people].sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)));
  const lengths: [number | null, string][] = [
    [null, "No end"],
    [15, "15 min"],
    [30, "30 min"],
    [60, "1 hour"],
    [120, "2 hours"],
  ];

  const save = async () => {
    setBusy(true);
    setError(null);
    const startsAtMs = allDay ? dayStart(startMs) : startMs;
    const input: DiaryInput = { forUser, title, kind, startsAtMs, endsAtMs: allDay || lengthMin === null ? null : startsAtMs + lengthMin * 60000, allDay, location: location || null, notes: notes || null, clientId: entry?.clientId ?? null, ticketId: entry?.ticketId ?? null, remindMinutes: remind };
    const err = await saveDiaryEntry(supabase, orgId, input, entry?.id);
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    onSaved();
  };
  const remove = async () => {
    if (!entry) return;
    setBusy(true);
    const err = await deleteDiaryEntry(supabase, entry.id);
    setBusy(false);
    if (err) return setError(err);
    onSaved();
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: "rgba(10,33,28,0.45)" }}>
        <Pressable style={{ flex: 1, minHeight: 60 }} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior="padding">
          <Animated.View entering={SlideInDown.duration(280)} style={{ ...glassBackdrop, maxHeight: "92%", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16, gap: 12 }} keyboardShouldPersistTaps="handled">
              <T v="label">{entry ? "Change the entry" : "Add to the diary"}</T>
              <TextInput
                autoFocus={!entry}
                value={title}
                onChangeText={(v) => setTitle(v.slice(0, 200))}
                placeholder="What is it? (Board meeting, call the bank…)"
                placeholderTextColor={color.ink3}
                multiline
                style={{ minHeight: 50, borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 16, color: color.ink, borderRadius: 16 }}
              />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {DIARY_KINDS.map((k) => (
                  <Chip key={k.key} label={k.label} on={kind === k.key} tone={k.hue} onPress={() => setKind(k.key)} />
                ))}
              </View>
              {everyone.length > 1 && (
                <View style={{ gap: 6 }}>
                  <T v="label">Whose diary</T>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {everyone.map((p) => (
                      <Chip key={p.id} label={p.id === me ? "Mine" : p.name} on={forUser === p.id} tone={kitFor(p.id).bg} onPress={() => setForUser(p.id)} />
                    ))}
                  </View>
                  {forUser !== me && <T v="small">{first(people.find((p) => p.id === forUser))} sees it in their diary and gets the reminder on their phone.</T>}
                </View>
              )}
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <T v="label">When</T>
                  <Pressable onPress={() => setAllDay((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: allDay }} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View style={{ width: 20, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: allDay ? color.forest700 : "transparent", borderWidth: allDay ? 0 : 1.5, borderColor: color.sand400 }}>{allDay && <Icon name="Check" size={13} color={color.paper} strokeWidth={2.4} />}</View>
                    <Text style={{ fontFamily: font.uiMedium, fontSize: 13.5, color: color.ink2 }}>All day</Text>
                  </Pressable>
                </View>
                <TimePick valueMs={startMs} onChange={setStartMs} nowMs={now} days={60} allDay={allDay} label="Start" />
              </View>
              {!allDay && (
                <View style={{ gap: 6 }}>
                  <T v="label">How long</T>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {lengths.map(([m, label]) => (
                      <Chip key={label} label={label} on={lengthMin === m} onPress={() => setLengthMin(m)} />
                    ))}
                  </View>
                </View>
              )}
              <View style={{ gap: 6 }}>
                <T v="label">Remind {forUser === me ? "me" : first(people.find((p) => p.id === forUser))}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {REMIND_CHOICES.map((r) => (
                    <Chip key={r.label} label={r.label} on={remind === r.minutes} onPress={() => setRemind(r.minutes)} />
                  ))}
                </View>
              </View>
              <TextInput value={location} onChangeText={(v) => setLocation(v.slice(0, 300))} placeholder="Where (optional)" placeholderTextColor={color.ink3} style={[glassInset, { minHeight: 46, borderRadius: 14, paddingHorizontal: 12, fontFamily: font.ui, fontSize: 15, color: color.ink }]} />
              <TextInput value={notes} onChangeText={(v) => setNotes(v.slice(0, 4000))} placeholder="Notes (optional): who's coming, what to bring" placeholderTextColor={color.ink3} multiline style={[glassInset, { minHeight: 64, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 14, color: color.ink, textAlignVertical: "top" }]} />
              {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable onPress={() => void save()} disabled={busy || title.trim().length < 2} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #4e7d70 0%, #1a4f43 60%)", opacity: busy || title.trim().length < 2 ? 0.5 : pressed ? 0.88 : 1 })}>
                  <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>{busy ? "Saving…" : entry ? "Save" : `Add · ${allDay ? dayWord(startMs, now) : `${dayWord(startMs, now)} ${clockOf(startMs)}`}`}</Text>
                </Pressable>
                {entry && (
                  <Pressable onPress={() => void remove()} disabled={busy} accessibilityRole="button" accessibilityLabel="Delete the entry" style={({ pressed }) => [glassInset, { minHeight: 48, borderRadius: 14, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 }]}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.breach }}>Delete</Text>
                  </Pressable>
                )}
              </View>
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}
