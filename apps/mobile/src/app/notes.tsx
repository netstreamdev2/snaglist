import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { frostedPaper, glassBackdrop, glassInset } from "@/components/glass";
import { useNow } from "@/components/tickets";
import { Avatar, Icon, ScreenHeader, T } from "@/components/ui";
import { loadDirectory, type Person } from "@/lib/data";
import { dayWord, deleteNote, loadNotes, noteHeading, saveNote, clockOf, sameDay, type Note } from "@/lib/diary";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { goBack } from "@/lib/nav";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";

/*
 * The notepad (2026-12-08), one of the PA tools: an admin's own notes,
 * private to them (nobody else, not even other admins, reads them), each
 * optionally about a person, pinned ones first. "Make it a task" puts a
 * note on your task list. Calm: fades only. Headings wrap; the list shows
 * the first lines of a long note, the whole note opens on tap.
 */

const first = (p: Person | undefined) => p?.name.split(" ")[0] ?? "Someone";

export default function NotesScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const now = useNow(60_000);
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";
  const isAdmin = viewer?.role === "admin";
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Note | "new" | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    const [n, p] = await Promise.all([loadNotes(supabase, orgId), loadDirectory(orgId)]);
    setNotes(n);
    setPeople(p);
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    void Promise.all([loadNotes(supabase, orgId), loadDirectory(orgId)]).then(([n, p]) => {
      if (!alive) return;
      setNotes(n);
      setPeople(p);
    });
    return () => {
      alive = false;
    };
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    const ch = supabase
      .channel(topic(`notes:${orgId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "notes", filter: `org_id=eq.${orgId}` }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [orgId, load]);

  const words = q.trim().toLowerCase();
  const shown = (notes ?? []).filter((n) => !words || `${n.title ?? ""} ${n.body} ${n.aboutUser ? (people.get(n.aboutUser)?.name ?? "") : ""}`.toLowerCase().includes(words));
  const stamp = (ms: number) => (sameDay(ms, now) ? clockOf(ms) : dayWord(ms, now));

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader eyebrow="Notes" title="For admins" onBack={() => goBack()} />
        <T style={{ padding: 16 }}>The notepad is one of the admins&apos; PA tools.</T>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Notes · only you see them" title="Notepad" onBack={() => goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 96 }}
        keyboardShouldPersistTaps="handled"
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
        <View style={[glassInset, { flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 14 }]}>
          <Icon name="Search" size={16} color={color.ink3} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search your notes" placeholderTextColor={color.ink3} accessibilityLabel="Search your notes" style={{ flex: 1, fontFamily: font.ui, fontSize: 15, color: color.ink, paddingVertical: 0 }} />
        </View>

        {notes === null ? (
          <View style={[frostedPaper, { height: 80, borderRadius: 20 }]} />
        ) : shown.length === 0 ? (
          <Animated.View entering={FadeIn.duration(200)} style={[frostedPaper, { borderRadius: 20, padding: 18, alignItems: "center", gap: 6 }]}>
            <Icon name="Signature" size={24} color={color.forest700} />
            <Text style={{ fontFamily: font.display, fontSize: 19, color: color.ink }}>{words ? "Nothing matches." : "A blank page."}</Text>
            <T v="small" style={{ textAlign: "center" }}>
              {words ? "Try other words." : "Jot down what the CEO asked for, who to call back, what was said in a meeting. Only you can read your notes."}
            </T>
          </Animated.View>
        ) : (
          shown.map((n, i) => (
            <Animated.View key={n.id} entering={FadeInDown.delay(Math.min(i, 6) * 35).duration(240)}>
              <Pressable onPress={() => setOpen(n)} accessibilityRole="button" style={({ pressed }) => [frostedPaper, { borderRadius: 20, padding: 14, gap: 5, opacity: pressed ? 0.9 : 1 }]}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 15.5, lineHeight: 21, color: color.ink }}>{noteHeading(n)}</Text>
                  {n.pinned && <Icon name="Pin" size={15} color={color.forest700} />}
                </View>
                {n.title && n.body.trim() ? (
                  <Text numberOfLines={4} style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink2 }}>
                    {n.body.trim()}
                  </Text>
                ) : null}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>{stamp(n.updatedAtMs)}</Text>
                  {n.aboutUser && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Avatar name={people.get(n.aboutUser)?.name ?? "?"} kit={kitFor(n.aboutUser)} size={16} />
                      <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>About {first(people.get(n.aboutUser))}</Text>
                    </View>
                  )}
                </View>
              </Pressable>
            </Animated.View>
          ))
        )}
      </ScrollView>

      <Pressable
        onPress={() => setOpen("new")}
        accessibilityRole="button"
        accessibilityLabel="New note"
        style={({ pressed }) => ({ position: "absolute", right: 18, bottom: insets.bottom + 18, height: 52, paddingHorizontal: 18, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #4e7d70 0%, #1a4f43 60%)", boxShadow: "0px 14px 26px -12px rgba(26,79,67,0.9)", opacity: pressed ? 0.9 : 1 })}
      >
        <Icon name="Plus" size={18} color={color.paper} strokeWidth={2.2} />
        <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>New note</Text>
      </Pressable>

      {open && orgId && (
        <NoteSheet
          key={open === "new" ? "new" : open.id}
          orgId={orgId}
          me={me}
          note={open === "new" ? null : open}
          people={[...people.values()].filter((p) => p.id !== me).sort((a, b) => a.name.localeCompare(b.name))}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            void load();
          }}
        />
      )}
    </View>
  );
}

function NoteSheet({ orgId, me, note, people, onClose, onSaved }: { orgId: string; me: string; note: Note | null; people: Person[]; onClose: () => void; onSaved: () => void }) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [about, setAbout] = useState<string | null>(note?.aboutUser ?? null);
  const [pinned, setPinned] = useState(note?.pinned ?? false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const empty = !title.trim() && !body.trim();

  const save = async () => {
    setBusy(true);
    const r = await saveNote(supabase, orgId, { title: title || null, body, aboutUser: about, clientId: note?.clientId ?? null, ticketId: note?.ticketId ?? null, pinned }, note?.id);
    setBusy(false);
    void Haptics.notificationAsync("error" in r ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if ("error" in r) return setMsg({ ok: false, text: r.error });
    onSaved();
  };
  const toTask = async () => {
    setBusy(true);
    const heading = noteHeading({ title, body });
    const { error } = await supabase.from("tasks").insert({ org_id: orgId, owner: me, title: heading.slice(0, 200), notes: body.trim().slice(0, 2000) || null });
    setBusy(false);
    void Haptics.notificationAsync(error ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    setMsg(error ? { ok: false, text: "That didn't save. Try again." } : { ok: true, text: "It's on your task list." });
  };
  const remove = async () => {
    if (!note) return;
    setBusy(true);
    const err = await deleteNote(supabase, note.id);
    setBusy(false);
    if (err) return setMsg({ ok: false, text: err });
    onSaved();
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: "rgba(10,33,28,0.45)" }}>
        <Pressable style={{ flex: 1, minHeight: 60 }} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior="padding">
          <Animated.View entering={SlideInDown.duration(280)} style={{ ...glassBackdrop, maxHeight: "94%", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16, gap: 12 }} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <T v="label">{note ? "Your note" : "New note"}</T>
                <Pressable onPress={() => setPinned((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: pinned }} accessibilityLabel="Pin to the top" hitSlop={6} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 34, borderRadius: 11, backgroundColor: pinned ? color.forest50 : pressed ? color.sand100 : "transparent" })}>
                  <Icon name="Pin" size={15} color={pinned ? color.forest700 : color.ink3} />
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: pinned ? color.forest700 : color.ink3 }}>{pinned ? "Pinned" : "Pin"}</Text>
                </Pressable>
              </View>
              <TextInput value={title} onChangeText={(v) => setTitle(v.slice(0, 200))} placeholder="Heading (optional)" placeholderTextColor={color.ink3} multiline style={{ fontFamily: font.display, fontSize: 22, lineHeight: 28, color: color.ink, paddingVertical: 4 }} />
              <TextInput
                autoFocus={!note}
                value={body}
                onChangeText={(v) => setBody(v.slice(0, 20000))}
                placeholder="Write it down…"
                placeholderTextColor={color.ink3}
                multiline
                style={[glassInset, { minHeight: 180, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 15.5, lineHeight: 22, color: color.ink, textAlignVertical: "top" }]}
                accessibilityLabel="Note"
              />
              {people.length > 0 && (
                <View style={{ gap: 6 }}>
                  <T v="label">About someone (optional)</T>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {[null, ...people.map((p) => p.id)].map((id) => {
                      const on = about === id;
                      const p = id ? people.find((x) => x.id === id) : undefined;
                      return (
                        <Pressable key={id ?? "none"} onPress={() => setAbout(id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, minHeight: 38, borderRadius: 12, borderWidth: 1, borderColor: on ? (id ? kitFor(id).bg : color.forest700) : "rgba(16,36,31,0.12)", backgroundColor: on ? "rgba(255,253,249,0.97)" : pressed ? color.sand100 : "rgba(255,255,255,0.75)" })}>
                          {p && <Avatar name={p.name} kit={kitFor(p.id)} size={20} />}
                          <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>{p ? p.name : "Nobody"}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
              {msg && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: msg.ok ? color.forest700 : color.breach }}>{msg.text}</Text>}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Pressable onPress={() => void save()} disabled={busy || empty} accessibilityRole="button" style={({ pressed }) => ({ flexGrow: 1, minHeight: 48, paddingHorizontal: 16, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #4e7d70 0%, #1a4f43 60%)", opacity: busy || empty ? 0.5 : pressed ? 0.88 : 1 })}>
                  <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>{busy ? "Saving…" : "Save"}</Text>
                </Pressable>
                <Pressable onPress={() => void toTask()} disabled={busy || empty} accessibilityRole="button" style={({ pressed }) => [glassInset, { minHeight: 48, borderRadius: 14, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 6, opacity: busy || empty ? 0.5 : pressed ? 0.8 : 1 }]}>
                  <Icon name="Tasks" size={16} color={color.forest700} />
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.forest700 }}>Make it a task</Text>
                </Pressable>
                {note && (
                  <Pressable onPress={() => void remove()} disabled={busy} accessibilityRole="button" accessibilityLabel="Delete the note" style={({ pressed }) => [glassInset, { minHeight: 48, borderRadius: 14, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 }]}>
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
