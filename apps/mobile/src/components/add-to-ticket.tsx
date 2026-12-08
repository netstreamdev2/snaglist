import { Image } from "expo-image";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition, SlideInDown, SlideOutDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { glass, glassInset } from "@/components/glass";
import { ticketLike } from "@/components/ticket-picker";
import { Icon } from "@/components/ui";
import { pickTickets, type ChatFile } from "@/lib/chat-core";
import * as Haptics from "@/lib/haptics";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { DESKS, isOn, STATUS, type Ticket } from "@/lib/tickets";

/*
 * Add to a ticket, on the phone (2026-12-05, the client asked; the console
 * has the same): photos and voice notes sent in chat go onto the ticket
 * they're about, by whoever sent them or anyone who received them. Long-press
 * the message → Add to a ticket. The files are copied as the person, so the
 * database's rules decide (they can read the chat file and are a member of
 * the ticket's workspace); they land in the ticket's private folder, show in
 * its photos, and its history says who added them. A line in the chat says
 * where they went. Videos stay in chat (tickets take photos and voice notes).
 */

/** What can go on a ticket: photos and voice notes. */
export const ticketable = (files: ChatFile[]) => files.filter((f) => f.kind === "image" || f.kind === "audio");

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "audio/webm": "webm", "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/3gpp": "3gp" };

/** Copy chat files onto a ticket, as the person: read from chat, upload to the ticket's folder, add the row. */
export async function addFilesToTicket({ orgId, ticketId, files, onStep }: { orgId: string; ticketId: string; files: ChatFile[]; onStep?: (done: number, path: string) => void }) {
  let done = 0;
  for (const f of ticketable(files)) {
    const { data: signed, error } = await supabase.storage.from("chat-files").createSignedUrl(f.path, 300);
    if (error || !signed) throw new Error("That file couldn't be read from the chat.");
    let body: ArrayBuffer;
    try {
      const res = await fetch(signed.signedUrl);
      if (!res.ok) throw new Error();
      body = await res.arrayBuffer();
    } catch {
      throw new Error("That file didn't download. Check your connection and try again.");
    }
    const type = (f.mime || (f.kind === "image" ? "image/jpeg" : "audio/mp4")).split(";")[0]!.trim().toLowerCase();
    const ext = EXT[type] ?? f.path.split(".").pop()?.toLowerCase() ?? (f.kind === "image" ? "jpg" : "m4a");
    const path = `${orgId}/${ticketId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const up = await supabase.storage.from("ticket-files").upload(path, body, { contentType: type, upsert: false });
    if (up.error) throw new Error(/mime|type/i.test(up.error.message) ? "Tickets take photos (JPEG, PNG, WebP) and voice notes." : "That didn't copy onto the ticket. Try again.");
    const { error: rowError } = await supabase.from("ticket_attachments").insert({ org_id: orgId, ticket_id: ticketId, kind: f.kind === "image" ? "photo" : "voice", path, duration_ms: f.kind === "audio" ? (f.duration_ms ?? null) : null });
    if (rowError) throw new Error("The file copied but didn't attach. Try again.");
    onStep?.(++done, f.path);
  }
  return done;
}

/** "2 photos and a voice note". */
export function filesWords(files: ChatFile[]) {
  const photos = files.filter((f) => f.kind === "image").length;
  const voices = files.filter((f) => f.kind === "audio").length;
  const one = (n: number, word: string, a: string) => (n === 1 ? `${a} ${word}` : `${n} ${word}s`);
  return [photos && one(photos, "photo", "a"), voices && one(voices, "voice note", "a")].filter(Boolean).join(" and ");
}

const mmss = (ms?: number) => (ms ? `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}` : "Voice");

type Step = { step: "pick" | "copying" | "done" | "error"; done: number; error?: string };

/**
 * The sheet: what's going (thumbnails), the ticket it goes to (the ones the
 * conversation mentions around it first, then yours, most urgent first;
 * search any number or word), the copy with a bar, then a check and a way
 * to the ticket.
 */
export function AddToTicketSheet({
  orgId,
  me,
  files,
  urls,
  tickets,
  suggested,
  onClose,
  onAdded,
  onOpen,
}: {
  orgId: string;
  me: string;
  files: ChatFile[];
  urls: Record<string, string>;
  tickets: Ticket[];
  /** Ticket codes the conversation mentions near this message, nearest first. */
  suggested: string[];
  onClose: () => void;
  onAdded: (t: Ticket, what: string) => void;
  onOpen: (t: Ticket) => void;
}) {
  const insets = useSafeAreaInsets();
  const going = useMemo(() => ticketable(files), [files]);
  const videos = files.filter((f) => f.kind === "video").length;
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<Ticket | null>(null);
  const [state, setState] = useState<Step>({ step: "pick", done: 0 });
  const see = useMemo(() => ticketLike(me), [me]);
  const named = useMemo(() => suggested.map((c) => tickets.find((t) => `SNG-${t.number}` === c)).filter((t): t is Ticket => Boolean(t)), [suggested, tickets]);
  const found = useMemo(() => {
    if (q.trim()) return pickTickets(tickets, q, see, 8);
    const rest = pickTickets(tickets, "", see, 6).filter((t) => !named.some((n) => n.id === t.id));
    return [...named, ...rest].slice(0, 6);
  }, [tickets, q, see, named]);
  const busy = state.step === "copying";
  // What already reached each ticket, so trying again after a failure doesn't add the same photo twice.
  const copied = useRef(new Map<string, Set<string>>());
  const close = () => {
    if (!busy) onClose();
  };

  const go = async (t: Ticket) => {
    void Haptics.selectionAsync();
    const have = copied.current.get(t.id) ?? new Set<string>();
    copied.current.set(t.id, have);
    setChosen(t);
    setState({ step: "copying", done: have.size });
    try {
      await addFilesToTicket({
        orgId,
        ticketId: t.id,
        files: going.filter((f) => !have.has(f.path)),
        onStep: (_, path) => {
          have.add(path);
          setState({ step: "copying", done: have.size });
        },
      });
      setState({ step: "done", done: going.length });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onAdded(t, filesWords(going));
    } catch (e) {
      setState({ step: "error", done: 0, error: (e as Error).message });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.5)" }}>
          <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="Close" />
        </Animated.View>
        <View style={{ flex: 1, justifyContent: "flex-end" }} pointerEvents="box-none">
          <Animated.View
            entering={SlideInDown.duration(320).easing(Easing.out(Easing.cubic))}
            exiting={SlideOutDown.duration(200)}
            style={{ maxHeight: "88%", backgroundColor: "#f6f1e7", paddingBottom: insets.bottom + 12, borderTopLeftRadius: 28, borderTopRightRadius: 28, boxShadow: "0px -18px 40px -20px rgba(10,33,28,0.5)" }}
          >
            <View style={{ alignSelf: "center", width: 42, height: 5, borderRadius: 3, backgroundColor: "rgba(16,36,31,0.18)", marginTop: 10 }} />
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 18, paddingTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.display, fontSize: 24, letterSpacing: -0.3, color: color.ink }}>
                  Add to a <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>ticket</Text>
                </Text>
                <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3, marginTop: 3 }}>
                  {cap(filesWords(going))} {going.length === 1 ? "goes" : "go"}{" into the ticket’s photos and voice notes; its history says you added "}{going.length === 1 ? "it" : "them"}.
                  {videos ? ` ${videos === 1 ? "The video stays" : "Videos stay"} in chat.` : ""}
                </Text>
              </View>
              <Pressable onPress={close} disabled={busy} hitSlop={10} accessibilityLabel="Close" style={[glass, { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }, busy && { opacity: 0.4 }]}>
                <Icon name="Close" size={16} color={color.ink} />
              </Pressable>
            </View>

            {/* What's going */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 14, gap: 8 }} style={{ flexGrow: 0 }}>
              {going.map((f, i) => (
                <Animated.View key={f.path} entering={ZoomIn.delay(80 + i * 60).duration(260)} style={{ width: 64, height: 64, borderRadius: 16, overflow: "hidden", boxShadow: "0px 10px 18px -12px rgba(16,36,31,0.6)" }}>
                  {f.kind === "image" ? (
                    urls[f.path] ? (
                      <Image source={{ uri: urls[f.path] }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={200} />
                    ) : (
                      <View style={{ flex: 1, backgroundColor: color.sand300 }} />
                    )
                  ) : (
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3, backgroundColor: color.forest700 }}>
                      <Icon name="Mic" size={20} color={color.paper} />
                      <Text style={{ fontFamily: font.monoMedium, fontSize: 10, color: "rgba(255,253,249,0.85)" }}>{mmss(f.duration_ms)}</Text>
                    </View>
                  )}
                  {state.step !== "pick" && state.step !== "error" && i < state.done && (
                    <Animated.View entering={FadeIn.duration(200)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(26,79,67,0.55)", alignItems: "center", justifyContent: "center" }}>
                      <Animated.View entering={ZoomIn.duration(240)}>
                        <Icon name="Check" size={24} color={color.paper} strokeWidth={2.4} />
                      </Animated.View>
                    </Animated.View>
                  )}
                </Animated.View>
              ))}
            </ScrollView>

            {state.step === "pick" && (
              <>
                <View style={[glass, { marginHorizontal: 18, flexDirection: "row", alignItems: "center", height: 50, borderRadius: 16 }]}>
                  <View style={{ width: 42, alignItems: "center" }}>
                    <Icon name="Search" size={18} color={color.forest700} />
                  </View>
                  <TextInput value={q} onChangeText={setQ} placeholder="Ticket number, title or client" placeholderTextColor="#9aa39f" autoCorrect={false} style={{ flex: 1, fontFamily: font.ui, fontSize: 16, color: color.ink }} />
                  {q ? (
                    <Pressable onPress={() => setQ("")} hitSlop={8} style={{ paddingHorizontal: 12 }} accessibilityLabel="Clear">
                      <Icon name="Close" size={15} color={color.ink3} />
                    </Pressable>
                  ) : null}
                </View>
                <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.1, color: color.ink3, marginTop: 14, marginHorizontal: 20 }}>
                  {q.trim() ? `${found.length || "NO"} MATCH${found.length === 1 ? "" : "ES"}` : named.length ? "MENTIONED HERE, THEN YOURS" : "YOURS FIRST, MOST URGENT FIRST"}
                </Text>
                <FlatList
                  data={found}
                  keyExtractor={(t) => t.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ padding: 18, paddingTop: 8, gap: 8 }}
                  ListEmptyComponent={<Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink3, textAlign: "center", marginTop: 10 }}>{q.trim() ? "No ticket matches that. Try its number." : "No open tickets yet."}</Text>}
                  renderItem={({ item: t, index }) => (
                    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(240)}>
                      <TicketChoice t={t} me={me} mentioned={named.some((n) => n.id === t.id)} onPress={() => void go(t)} />
                    </Animated.View>
                  )}
                />
              </>
            )}

            {state.step === "copying" && chosen && (
              <Animated.View entering={FadeIn.duration(200)} style={[glass, { marginHorizontal: 18, marginBottom: 6, padding: 16, gap: 12 }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <ActivityIndicator color={color.forest700} />
                  <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>
                    Copying {Math.min(state.done + 1, going.length)} of {going.length} onto SNG-{chosen.number}
                  </Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: "rgba(16,36,31,0.08)", overflow: "hidden" }}>
                  <Animated.View layout={LinearTransition.duration(320)} style={{ height: 6, borderRadius: 3, width: `${Math.max(8, (state.done / going.length) * 100)}%`, backgroundColor: color.forest700 }} />
                </View>
              </Animated.View>
            )}

            {state.step === "done" && chosen && (
              <Animated.View entering={FadeInDown.duration(280)} style={{ marginHorizontal: 18, marginBottom: 6, gap: 14 }}>
                <View style={[glass, { padding: 16, flexDirection: "row", alignItems: "center", gap: 14 }]}>
                  <Animated.View entering={ZoomIn.springify().damping(14)} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color.forest700, alignItems: "center", justifyContent: "center", boxShadow: "0px 10px 22px -10px rgba(26,79,67,0.9)" }}>
                    <Icon name="Check" size={24} color={color.paper} strokeWidth={2.4} />
                  </Animated.View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: font.uiBold, fontSize: 15.5, color: color.ink }}>Added to SNG-{chosen.number}</Text>
                    <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink2, marginTop: 1 }}>{chosen.title}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Pressable onPress={onClose} style={({ pressed }) => [glass, { flex: 1, height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center" }, pressed && { transform: [{ scale: 0.97 }] }]}>
                    <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.ink }}>Done</Text>
                  </Pressable>
                  <Pressable onPress={() => onOpen(chosen)} style={({ pressed }) => [{ flex: 1.4, height: 50, borderRadius: 16, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #3d7364 0%, #1a4f43 60%)", boxShadow: "0px 12px 24px -12px rgba(26,79,67,0.85)" }, pressed && { transform: [{ scale: 0.97 }] }]}>
                    <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>Open the ticket</Text>
                    <Icon name="ArrowRight" size={16} color={color.paper} />
                  </Pressable>
                </View>
              </Animated.View>
            )}

            {state.step === "error" && (
              <Animated.View entering={FadeInDown.duration(240)} style={{ marginHorizontal: 18, marginBottom: 6, gap: 12 }}>
                <View style={[glass, { padding: 16, flexDirection: "row", gap: 12 }]}>
                  <Icon name="Alert" size={20} color={color.breach} />
                  <Text style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 14, lineHeight: 19, color: color.ink }}>{state.error}</Text>
                </View>
                <Pressable onPress={() => setState({ step: "pick", done: 0 })} style={({ pressed }) => [glass, { height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center" }, pressed && { transform: [{ scale: 0.97 }] }]}>
                  <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.ink }}>Try again</Text>
                </Pressable>
              </Animated.View>
            )}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A ticket to pick: desk colour, number, the whole title (never cut), client, status, and tags. */
function TicketChoice({ t, me, mentioned, onPress }: { t: Ticket; me: string; mentioned: boolean; onPress: () => void }) {
  const desk = DESKS[t.desk];
  const mine = (isOn(t, me) || t.createdBy === me) && t.status !== "done";
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [glassInset, { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10, paddingLeft: 12, paddingRight: 12, borderRadius: 18 }, mentioned && { borderColor: "rgba(26,79,67,0.35)", borderWidth: 1.5 }, pressed && { backgroundColor: color.forest50, transform: [{ scale: 0.985 }] }]}>
      <View style={{ width: 5, alignSelf: "stretch", borderRadius: 3, backgroundColor: desk.kit.bg }} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: color.ink }}>SNG-{t.number}</Text>
          {mentioned && <Tag text="Mentioned" tone={color.forest700} />}
          {mine && <Tag text="Yours" tone={desk.kit.bg} />}
        </View>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, lineHeight: 19, color: color.ink }}>{t.title}</Text>
        <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3 }}>{[t.client, t.status === "done" ? "Closed" : STATUS[t.status]].filter(Boolean).join(" · ")}</Text>
      </View>
      <Icon name="ArrowRight" size={16} color={color.ink3} />
    </Pressable>
  );
}

function Tag({ text, tone }: { text: string; tone: string }) {
  return (
    <View style={{ paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6, backgroundColor: `${tone}1f` }}>
      <Text style={{ fontFamily: font.uiBold, fontSize: 10, letterSpacing: 0.4, color: tone }}>{text.toUpperCase()}</Text>
    </View>
  );
}
