import { goBack } from "@/lib/nav";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "@/lib/haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View, type TextInputInstance } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, SlideInDown, SlideInLeft, SlideInRight, SlideOutDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn } from "react-native-reanimated";
import Svg, { Polygon } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AddToTicketSheet, filesWords, ticketable } from "@/components/add-to-ticket";
import { glass, glassBackdrop, frostedPaper } from "@/components/glass";
import { Square } from "@/components/person-select";
import { Icon } from "@/components/ui";
import { TicketPeek, TicketStub } from "@/components/ticket-peek";
import { TicketPicker, ticketLike } from "@/components/ticket-picker";
import { requestTranscript, TranscriptsContext, VoiceTranscript, type TranscriptsApi } from "@/components/voice-transcript";
import { COMMANDS, clockOf, dayLabel, EMOJIS, firstName, LIMITS, mentionFor, messageFromRow, nameIndex, parseCommand, pickTickets, QUICK_REACTIONS, TOKEN, type ChatChannel, type ChatFile, type ChatMessage, type ChatPerson, type ChatReaction, type ChatTranscript } from "@/lib/chat-core";
import { deleteMessage, editMessage, loadChannels, loadMessages, loadReactions, loadTranscripts, markRead, runCommand, sendMessage, signFiles, toggleReaction } from "@/lib/chat-data";
import { chatPeople, saveToGallery, setOpenChat, stoppedTyping, uploadFromPhone, usePresence, type LocalChatFile } from "@/lib/chat-mobile";
import { loadTickets } from "@/lib/data";
import { kitFor, type Kit } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { DESKS, type Ticket } from "@/lib/tickets";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const asPerson = (p: ChatPerson | undefined) => (p ? { id: p.id, name: p.name, role: "user" as const, title: p.title ?? null, management: false, joined: "" } : null);

type Action = "ticket" | "reply" | "copy" | "edit" | "delete";
type Pending = { id: string; local: LocalChatFile; state: "uploading" | "ready" | "failed"; done?: ChatFile; error?: string };
type Suggestion = { key: string; insert: string; title: string; hint?: string; person?: ChatPerson; desk?: string };

/* ── Text with @people and @SNG ticket chips ──────────────── */

function Rich({ text, me, index, tickets, ink, onTicket, chip = "rgba(255,255,255,0.22)" }: { text: string; me: string; index: Map<string, ChatPerson>; tickets: Map<string, Ticket>; ink: string; onTicket: (t: Ticket) => void; chip?: string }) {
  return (
    <Text style={{ fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: ink }}>
      {text.split(TOKEN).map((part, i) => {
        if (i % 2 === 0) return part;
        const body = part.slice(1);
        if (/^[A-Za-z]+-\d+$/.test(body)) {
          const t = tickets.get(body.toUpperCase());
          return (
            <Text key={i} onPress={t ? () => onTicket(t) : undefined} style={{ fontFamily: font.monoMedium, fontSize: 13, color: ink, backgroundColor: chip, textDecorationLine: t ? "underline" : "none" }}>
              {` ${body.toUpperCase()}${t ? ` · ${t.title.slice(0, 28)}${t.title.length > 28 ? "…" : ""}` : ""} `}
            </Text>
          );
        }
        if (body.toLowerCase() === "here") return <Text key={i} style={{ fontFamily: font.uiBold }}>@here</Text>;
        const p = index.get(body.toLowerCase());
        if (!p) return part;
        return (
          <Text key={i} style={{ fontFamily: font.uiBold, backgroundColor: p.id === me ? "rgba(255,214,150,0.5)" : chip }}>
            @{firstName(p.name)}
          </Text>
        );
      })}
    </Text>
  );
}

/* ── Files in a bubble ────────────────────────────────────── */

/** Bars for a voice note, made from its path so they're stable (the same shape as on the console). */
function barsFor(seed: string, n = 26) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    h = Math.imul(h ^ (i + 1), 16777619);
    out.push(0.25 + ((h >>> 0) % 1000) / 1333);
  }
  return out;
}

let pendingSeq = 0;

function Voice({ url, file, kit }: { url?: string; file: ChatFile; kit: Kit }) {
  const player = useAudioPlayer(url ?? null);
  const status = useAudioPlayerStatus(player);
  const total = (status.duration || (file.duration_ms ?? 0) / 1000) * 1000;
  const at = status.currentTime * 1000;
  const progress = total > 0 ? Math.min(1, at / total) : 0;
  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      void player.seekTo(0);
    }
  }, [status.didJustFinish, player]);
  const bars = useMemo(() => barsFor(file.path), [file.path]);
  return (
    <View style={{ gap: 6, width: 236 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, width: 236, paddingVertical: 2 }}>
      <Pressable onPress={() => (status.playing ? player.pause() : player.play())} disabled={!url} accessibilityLabel={status.playing ? "Pause voice note" : "Play voice note"} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", backgroundColor: kit.fg, borderRadius: 12 }}>
        <Icon name={status.playing ? "Pause" : "Play"} size={16} color={kit.bg} />
      </Pressable>
      <View style={{ flex: 1, height: 28, flexDirection: "row", alignItems: "center", gap: 2 }}>
        {bars.map((b, i) => (
          <View key={i} style={{ flex: 1, borderRadius: 1, height: `${b * 100}%`, backgroundColor: kit.fg, opacity: i / bars.length < progress ? 1 : 0.4 }} />
        ))}
      </View>
      <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: kit.fg }}>{mmss(status.playing || at > 0 ? at : total)}</Text>
    </View>
    <VoiceTranscript path={file.path} kit={kit} />
    </View>
  );
}

type Viewable = { src: string; name?: string };

function Files({ files, urls, kit, onImage, onVideo }: { files: ChatFile[]; urls: Record<string, string>; kit: Kit; onImage: (items: Viewable[], index: number) => void; onVideo: (u: string) => void }) {
  const images = files.filter((f) => f.kind === "image");
  const viewable = images.filter((f) => urls[f.path]).map((f) => ({ src: urls[f.path]!, name: f.name }));
  return (
    <View style={{ gap: 4 }}>
      {/* Photos as small squares; tap for the viewer */}
      {images.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 3, maxWidth: 3 * 76 + 6 }}>
          {images.map((f) => {
            const u = urls[f.path];
            return (
              <Pressable key={f.path} onPress={() => u && onImage(viewable, Math.max(0, viewable.findIndex((v) => v.src === u)))} accessibilityLabel="Open photo" style={({ pressed }) => [{ width: 76, height: 76, backgroundColor: "rgba(0,0,0,0.15)", borderRadius: 16, overflow: "hidden" }, pressed && { opacity: 0.8 }]}>
                {u ? <Image source={{ uri: u }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={200} /> : <ActivityIndicator style={{ flex: 1 }} color={kit.fg} />}
              </Pressable>
            );
          })}
        </View>
      )}
      {files
        .filter((f) => f.kind !== "image")
        .map((f) =>
          f.kind === "video" ? (
            <Pressable key={f.path} onPress={() => urls[f.path] && onVideo(urls[f.path]!)} accessibilityLabel="Play video" style={{ width: 236, height: 150, backgroundColor: color.forest950, alignItems: "center", justifyContent: "center", borderRadius: 16 }}>
              <View style={{ width: 52, height: 52, alignItems: "center", justifyContent: "center", backgroundColor: color.sand400, borderRadius: 16 }}>
                <Icon name="Play" size={24} color={color.forest950} />
              </View>
              <Text style={{ position: "absolute", left: 8, bottom: 6, fontFamily: font.mono, fontSize: 10.5, color: color.sand300 }}>Video{f.size ? ` · ${(f.size / 1048576).toFixed(1)} MB` : ""}</Text>
            </Pressable>
          ) : (
            <Voice key={f.path} url={urls[f.path]} file={f} kit={kit} />
          ),
        )}
    </View>
  );
}

function VideoSheet({ url, onClose }: { url: string; onClose: () => void }) {
  const player = useVideoPlayer(url, (p) => p.play());
  return (
    <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center" }}>
      <VideoView player={player} style={{ width: "100%", height: "70%" }} nativeControls fullscreenOptions={{ enable: true }} contentFit="contain" />
      <Pressable onPress={onClose} accessibilityLabel="Close video" style={{ position: "absolute", top: 50, right: 16, width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: color.paper, borderRadius: 13 }}>
        <Icon name="Close" size={18} color={color.ink} />
      </Pressable>
    </View>
  );
}

/** Full-screen photos: swipe between them, jump with the squares below, save to the gallery. */
function PhotoViewer({ items, start, onClose }: { items: Viewable[]; start: number; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pager = useRef<FlatList<Viewable>>(null);
  const [at, setAt] = useState(start);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [note, setNote] = useState<string | null>(null);
  const current = items[at];

  const jump = (i: number) => {
    setAt(i);
    setSaving("idle");
    pager.current?.scrollToIndex({ index: i, animated: true });
  };
  const save = async () => {
    if (!current) return;
    setSaving("saving");
    const err = await saveToGallery(current.src, current.name);
    setSaving(err ? "idle" : "saved");
    setNote(err);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
  };

  return (
    <View style={{ flex: 1, backgroundColor: "rgba(5,20,16,0.97)" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 8 }}>
        <Text style={{ flex: 1, fontFamily: font.mono, fontSize: 12, color: color.sand300 }}>{items.length > 1 ? `${at + 1} / ${items.length}` : "Photo"}</Text>
        <Pressable onPress={() => void save()} disabled={saving !== "idle"} accessibilityLabel="Save to gallery" style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: 42, paddingHorizontal: 14, backgroundColor: saving === "saved" ? color.forest700 : color.sand400, borderRadius: 12 }, pressed && { opacity: 0.85 }]}>
          {saving === "saving" ? <ActivityIndicator size="small" color={color.forest950} /> : <Icon name={saving === "saved" ? "Check" : "ArrowRight"} size={16} color={saving === "saved" ? color.paper : color.forest950} />}
          <Text style={{ fontFamily: font.uiBold, fontSize: 13.5, color: saving === "saved" ? color.paper : color.forest950 }}>{saving === "saved" ? "Saved" : "Save"}</Text>
        </Pressable>
        <Pressable onPress={onClose} accessibilityLabel="Close" style={{ width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: color.paper, borderRadius: 13 }}>
          <Icon name="Close" size={18} color={color.ink} />
        </Pressable>
      </View>
      {note && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: "#f3b2a8", paddingHorizontal: 14 }}>{note}</Text>}
      <FlatList
        ref={pager}
        data={items}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={start}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(it) => it.src}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          if (i !== at) {
            setAt(i);
            setSaving("idle");
          }
        }}
        renderItem={({ item }) => (
          <Pressable onPress={onClose} style={{ width, flex: 1, justifyContent: "center" }}>
            <Image source={{ uri: item.src }} style={{ width, height: "88%" }} contentFit="contain" transition={150} />
          </Pressable>
        )}
      />
      {items.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 12, flexGrow: 1, justifyContent: "center" }}>
          {items.map((it, i) => (
            <Pressable key={it.src} onPress={() => jump(i)} accessibilityLabel={`Photo ${i + 1}`} style={{ width: 52, height: 52, borderWidth: 2, borderColor: i === at ? color.sand400 : "transparent", opacity: i === at ? 1 : 0.55, borderRadius: 16, overflow: "hidden" }}>
              <Image source={{ uri: it.src }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/* ── Typing dots ──────────────────────────────────────────── */

function Dot({ i }: { i: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    y.set(withRepeat(withSequence(withTiming(-4, { duration: 300 + i * 0 }), withTiming(0, { duration: 300 }), withTiming(0, { duration: 300 + i * 140 })), -1));
  }, [reduced, y, i]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return <Animated.View style={[{ width: 6, height: 6, backgroundColor: color.ink3, borderRadius: 2 }, style]} />;
}

/* ── The screen ───────────────────────────────────────────── */

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";

  const [channel, setChannel] = useState<ChatChannel | null>(null);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [tickets, setTickets] = useState<Map<string, Ticket>>(new Map());
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [more, setMore] = useState(false);
  const [reactions, setReactions] = useState<Record<string, ChatReaction[]>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [transcripts, setTranscripts] = useState<Record<string, ChatTranscript>>({});
  const [peek, setPeek] = useState<Ticket | null>(null);
  const [ticketPicker, setTicketPicker] = useState(false);
  const { online, typingIn, sendTyping } = usePresence(orgId, me);
  const [photos, setPhotos] = useState<{ items: Viewable[]; index: number } | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [acting, setActing] = useState<ChatMessage | null>(null);
  // Photos and voice notes on their way to a ticket: which, and the tickets mentioned around them.
  const [adding, setAdding] = useState<{ files: ChatFile[]; suggested: string[] } | null>(null);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const transcriptsApi = useMemo<TranscriptsApi>(
    () => ({
      get: (path) => transcripts[path],
      request: async (path) => {
        const r = await requestTranscript(path);
        if ("error" in r) return r.error;
        setTranscripts((t) => ({ ...t, [path]: r.transcript }));
        return null;
      },
    }),
    [transcripts],
  );
  const index = useMemo(() => nameIndex(people), [people]);

  const sign = useCallback(async (ms: ChatMessage[]) => {
    const paths = ms.flatMap((m) => m.files.map((f) => f.path));
    if (!paths.length) return;
    const got = await signFiles(supabase, paths);
    setUrls((u) => ({ ...u, ...got }));
  }, []);

  // While this conversation is on screen, alerts for it are skipped.
  useEffect(() => {
    if (!id) return;
    setOpenChat(id);
    return () => setOpenChat(null);
  }, [id]);

  // Load: the conversation, people, tickets (for chips), the latest messages.
  useEffect(() => {
    if (!id || !orgId || !me) return;
    let live = true;
    void (async () => {
      const ps = await chatPeople(orgId);
      const [cs, ms, ts] = await Promise.all([loadChannels(supabase, orgId, me, ps), loadMessages(supabase, id), loadTickets(orgId)]);
      if (!live) return;
      setPeople(ps);
      setChannel(cs.find((c) => c.id === id) ?? null);
      setTickets(new Map(ts.map((t) => [`SNG-${t.number}`, t])));
      setMessages(ms);
      setMore(ms.length >= 60);
      const voiced = ms.filter((m) => m.files.some((f) => f.kind === "audio")).map((m) => m.id);
      const [rx, tx] = await Promise.all([loadReactions(supabase, ms.map((m) => m.id)), loadTranscripts(supabase, voiced)]);
      setReactions(rx);
      setTranscripts(tx);
      void sign(ms);
      void markRead(supabase, id);
    })();
    return () => {
      live = false;
    };
  }, [id, orgId, me, sign]);

  // Live: new and changed messages (reactions arrive as message updates), typing and presence.
  useEffect(() => {
    if (!id || !orgId) return;
    const ch = supabase
      .channel(topic(`chat-room:${id}:${me}`))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `channel_id=eq.${id}` }, (p) => {
        const m = messageFromRow(p.new);
        setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [...(prev ?? []), m]));
        void sign([m]);
        void markRead(supabase, id);
        if (m.author) stoppedTyping(id, m.author);
        if (m.author !== me) void Haptics.selectionAsync();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages", filter: `channel_id=eq.${id}` }, (p) => {
        const m = messageFromRow(p.new);
        setMessages((prev) => prev?.map((x) => (x.id === m.id ? m : x)) ?? prev);
        void loadReactions(supabase, [m.id]).then((rx) => setReactions((r) => ({ ...r, ...rx })));
        // A transcript also arrives as a message update.
        if (m.files.some((f) => f.kind === "audio")) void loadTranscripts(supabase, [m.id]).then((tx) => setTranscripts((t) => ({ ...t, ...tx })));
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [id, orgId, me, sign]);

  const earlier = async () => {
    if (!id || !messages?.length) return;
    const older = await loadMessages(supabase, id, messages[0]!.createdAt);
    setMessages((prev) => [...older, ...(prev ?? [])]);
    setMore(older.length >= 60);
    const [rx, tx] = await Promise.all([loadReactions(supabase, older.map((m) => m.id)), loadTranscripts(supabase, older.filter((m) => m.files.some((f) => f.kind === "audio")).map((m) => m.id))]);
    setReactions((r) => ({ ...r, ...rx }));
    setTranscripts((t) => ({ ...t, ...tx }));
    void sign(older);
  };

  /* Writing */
  const [draft, setDraft] = useState("");
  const [caret, setCaret] = useState(0);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [attach, setAttach] = useState(false);
  const input = useRef<TextInputInstance>(null);
  const focusInput = useCallback(() => input.current?.focus(), []);
  const lastTyping = useRef(0);

  const say = (e: string) => {
    setError(e);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setTimeout(() => setError((x) => (x === e ? null : x)), 4500);
  };

  const addLocal = (files: LocalChatFile[]) => {
    if (!orgId || !id) return;
    for (const f of files.slice(0, LIMITS.files - pending.length)) {
      if (f.size && f.size > LIMITS[f.kind]) {
        say(`${f.kind === "video" ? "Videos" : "Photos"} can be up to ${LIMITS[f.kind] / 1048576} MB.`);
        continue;
      }
      const pid = `p${++pendingSeq}`;
      setPending((p) => [...p, { id: pid, local: f, state: "uploading" }]);
      uploadFromPhone({ orgId, channelId: id, me }, f)
        .then((done) => setPending((p) => p.map((x) => (x.id === pid ? { ...x, state: "ready", done } : x))))
        .catch((e: Error) => setPending((p) => p.map((x) => (x.id === pid ? { ...x, state: "failed", error: e.message } : x))));
    }
  };

  const pickMedia = async (camera: boolean) => {
    setAttach(false);
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return say(camera ? "Camera access is off for Snaglist in Android settings." : "Photo access is off for Snaglist in Android settings.");
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images", "videos"], quality: 0.7, videoMaxDuration: 90, allowsMultipleSelection: !camera, selectionLimit: LIMITS.files - pending.length };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    addLocal(res.assets.map((a) => ({ uri: a.uri, kind: a.type === "video" ? "video" : "image", mime: a.mimeType ?? (a.type === "video" ? "video/mp4" : "image/jpeg"), name: a.fileName ?? undefined, size: a.fileSize ?? undefined, width: a.width, height: a.height })));
  };

  const send = async (extraFiles?: ChatFile[]) => {
    if (!orgId || !id || !channel || sending) return;
    const text = draft.trim();
    if (editing) {
      if (!text) return;
      setSending(true);
      const err = await editMessage(supabase, editing.id, text);
      setSending(false);
      if (err) return say(err);
      setEditing(null);
      setDraft("");
      return;
    }
    if (pending.some((p) => p.state === "uploading")) return say("Hang on, still uploading.");
    const files = extraFiles ?? pending.filter((p) => p.state === "ready").map((p) => p.done!);
    if (!text && !files.length) return;

    if (text.startsWith("/") && !files.length) {
      const cmd = parseCommand(text, index);
      if (cmd) {
        setSending(true);
        const r = await runCommand(supabase, { orgId, channel, people }, cmd);
        setSending(false);
        if (r.error) return say(r.error);
        setDraft("");
        if (r.post) await sendMessage(supabase, { orgId, channelId: id, body: r.post, kind: "command" });
        if (r.open) router.replace({ pathname: "/chat/[id]", params: { id: r.open } });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        return;
      }
    }

    setSending(true);
    const res = await sendMessage(supabase, { orgId, channelId: id, body: extraFiles ? "" : text, replyTo: replyTo?.id, files });
    setSending(false);
    if ("error" in res) return say(res.error);
    setMessages((prev) => (prev?.some((x) => x.id === res.message.id) ? prev : [...(prev ?? []), res.message]));
    void sign([res.message]);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!extraFiles) {
      setDraft("");
      setPending([]);
    }
    setReplyTo(null);
  };

  /* Voice notes */
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 200);
  const recording = rec.isRecording;
  const startVoice = async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return say("Microphone access is off for Snaglist in Android settings.");
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };
  const stopVoice = async (keep: boolean) => {
    const ms = rec.durationMillis;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (!keep || !recorder.uri || ms < 600 || !orgId || !id) return;
    setSending(true);
    try {
      const done = await uploadFromPhone({ orgId, channelId: id, me }, { uri: recorder.uri, kind: "audio", mime: "audio/mp4", name: "voice-note.m4a", duration_ms: Math.min(ms, LIMITS.voiceMs) });
      setSending(false);
      await send([done]);
    } catch (e) {
      setSending(false);
      say((e as Error).message);
    }
  };
  useEffect(() => {
    if (recording && rec.durationMillis >= LIMITS.voiceMs) void Promise.resolve().then(() => stopVoice(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stop exactly at the limit
  }, [recording, rec.durationMillis]);

  /* Reactions */
  const react = async (m: ChatMessage, e: string) => {
    const on = !(reactions[m.id] ?? []).find((r) => r.emoji === e)?.users.includes(me);
    void Haptics.selectionAsync();
    setReactions((r) => {
      const list = (r[m.id] ?? []).map((x) => ({ ...x, users: [...x.users] }));
      const hit = list.find((x) => x.emoji === e);
      if (on) {
        if (hit) hit.users.push(me);
        else list.push({ emoji: e, users: [me] });
      } else if (hit) hit.users = hit.users.filter((u) => u !== me);
      return { ...r, [m.id]: list.filter((x) => x.users.length) };
    });
    const err = await toggleReaction(supabase, m.id, e, me, on);
    if (err) say(err);
  };

  /* Suggestions */
  const suggestions = useMemo((): Suggestion[] => {
    const upto = draft.slice(0, caret);
    if (/^\/\w*$/.test(upto)) {
      const q = upto.slice(1).toLowerCase();
      return COMMANDS.filter((c) => c.name.startsWith(q)).map((c) => ({ key: c.name, insert: `/${c.name} `, title: `/${c.name}`, hint: `${c.hint} · ${c.usage}` }));
    }
    // # for tickets: #1036, #router, or just # for yours.
    const hash = upto.match(/(?:^|\s)#([\w-]*)$/);
    if (hash) {
      return pickTickets([...tickets.values()], hash[1]!, ticketLike(me), hash[1] ? 5 : 4).map((t) => ({ key: t.id, insert: `@SNG-${t.number} `, title: `SNG-${t.number}`, hint: t.title, desk: t.desk }));
    }
    const at = upto.match(/@([\w-]*)$/);
    if (!at) return [];
    const q = at[1]!.toLowerCase();
    const ps = people
      .filter((p) => p.id !== me && (p.name.toLowerCase().includes(q) || (p.title ?? "").toLowerCase().includes(q)))
      .slice(0, 5)
      .map((p) => ({ key: p.id, insert: `${mentionFor(p, people)} `, title: p.name, hint: p.title ?? undefined, person: p }));
    const ts = /^(s|sn|sng|sng-\d*|\d+)$/.test(q)
      ? pickTickets([...tickets.values()], q.replace(/^s(ng?)?-?$/, ""), ticketLike(me), 4)
          .map((t) => ({ key: t.id, insert: `@SNG-${t.number} `, title: `SNG-${t.number}`, hint: t.title, desk: t.desk }))
      : [];
    return [...ps, ...ts];
  }, [draft, caret, people, me, tickets]);

  const apply = (s: Suggestion) => {
    const upto = draft.slice(0, caret);
    const start = upto.startsWith("/") && !upto.includes(" ") ? 0 : Math.max(upto.lastIndexOf("@"), upto.lastIndexOf("#"));
    const next = draft.slice(0, start) + s.insert + draft.slice(caret);
    setDraft(next);
    setCaret(start + s.insert.length);
    void Haptics.selectionAsync();
  };

  const onText = (t: string) => {
    // One character typed: was it a # starting a word? Then open "Mention a ticket" instead.
    if (t.length === draft.length + 1) {
      let i = 0;
      while (i < draft.length && t[i] === draft[i]) i++;
      if (t[i] === "#" && (i === 0 || /\s/.test(t[i - 1]!))) {
        setDraft(t);
        setTimeout(() => setDraft(draft), 0);
        setCaret(i);
        setEmoji(false);
        setAttach(false);
        setTicketPicker(true);
        void Haptics.selectionAsync();
        return;
      }
    }
    setDraft(t);
    if (!id || !t.trim() || Date.now() - lastTyping.current < 2000) return;
    lastTyping.current = Date.now();
    sendTyping(id);
  };

  /** Tickets the conversation mentions around a message, nearest first (at most three). */
  const mentionedNear = (mid: string) => {
    const all = messages ?? [];
    const i = all.findIndex((x) => x.id === mid);
    const order = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -8, 8, -10, 10].map((d) => all[i + d]).filter((x): x is ChatMessage => Boolean(x));
    const codes: string[] = [];
    for (const x of order) for (const hit of x.body.matchAll(/@([A-Za-z]+-\d+)/g)) if (!codes.includes(hit[1]!.toUpperCase())) codes.push(hit[1]!.toUpperCase());
    return codes.filter((c) => tickets.has(c)).slice(0, 3);
  };

  const doAction = (key: Action, m: ChatMessage) => {
    setActing(null);
    if (key === "ticket") setAdding({ files: m.files, suggested: mentionedNear(m.id) });
    else if (key === "reply") {
      setReplyTo(m);
      setEditing(null);
      focusInput();
    } else if (key === "copy") void Clipboard.setStringAsync(m.body);
    else if (key === "edit") {
      setEditing(m);
      setReplyTo(null);
      setDraft(m.body);
      focusInput();
    } else void deleteMessage(supabase, m.id);
  };

  /* Rendering */
  const list = useMemo(() => [...(messages ?? [])].reverse(), [messages]);
  const other = channel?.other ? byId.get(channel.other) : undefined;
  const typingNames = id ? typingIn(id).map((p) => firstName(byId.get(p)?.name ?? "Someone")) : [];
  const openTicket = (t: Ticket) => {
    void Haptics.selectionAsync();
    setPeek(t);
  };
  const viewTicket = (t: Ticket) => {
    setPeek(null);
    router.push({ pathname: "/ticket/[id]", params: { id: t.id } });
  };
  /** From the ticket picker: @SNG-1036 at the caret, with a space either side. */
  const insertTicket = (t: Ticket) => {
    const before = draft.slice(0, caret);
    const chip = `${before && !/\s$/.test(before) ? " " : ""}@SNG-${t.number} `;
    setDraft(before + chip + draft.slice(caret));
    setCaret(before.length + chip.length);
    setTicketPicker(false);
    void Haptics.selectionAsync();
    requestAnimationFrame(() => input.current?.focus());
  };
  /** The tickets a message mentions, in order, once each (at most three). */
  const mentioned = (body: string) => [...new Set((body.match(/@[A-Za-z]+-\d+/g) ?? []).map((x) => x.slice(1).toUpperCase()))].map((c) => tickets.get(c)).filter((t): t is Ticket => Boolean(t)).slice(0, 3);
  const hasContent = Boolean(draft.trim() || pending.length || editing);

  return (
    <TranscriptsContext.Provider value={transcriptsApi}>
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top }}>
      {/* Header */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, marginHorizontal: 10, marginTop: 4, backgroundColor: "rgba(255,253,249,0.62)", borderWidth: 1, borderColor: "rgba(255,255,255,0.9)", borderRadius: 22, boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.95), 0px 14px 28px -20px rgba(16,36,31,0.45)" }}>
        <Pressable onPress={() => goBack()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={({ pressed }) => [{ width: 40, height: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, ...frostedPaper, borderRadius: 13 }, pressed && { backgroundColor: color.sand100 }]}>
          <View style={{ transform: [{ rotate: "180deg" }] }}>
            <Icon name="ArrowRight" size={18} color={color.ink} />
          </View>
        </Pressable>
        {channel?.kind === "dm" ? (
          <View>
            <Square person={asPerson(other)} size={40} />
            <View style={{ position: "absolute", right: -3, bottom: -3, width: 11, height: 11, borderWidth: 2, borderColor: color.sand200, backgroundColor: channel.other && online.has(channel.other) ? color.ok : color.sand400, borderRadius: 3 }} />
          </View>
        ) : (
          <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: kitFor(`channel:${channel?.name ?? ""}`).bg }}>
            <Icon name="Hash" size={20} color={kitFor(`channel:${channel?.name ?? ""}`).fg} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 21, color: color.ink }}>
            {channel ? (channel.kind === "dm" ? channel.name : `#${channel.name}`) : "…"}
          </Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12, color: typingNames.length ? color.forest700 : color.ink3 }}>
            {typingNames.length ? `${typingNames.join(", ")} typing…` : channel?.kind === "dm" ? `${other?.title ?? "Direct message"} · ${channel.other && online.has(channel.other) ? "online" : "offline"}` : (channel?.topic ?? `${online.size} online`)}
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <FlatList
          data={list}
          inverted
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10 }}
          onEndReached={() => more && void earlier()}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            !more && messages ? (
              <View style={{ alignItems: "center", paddingVertical: 24, gap: 6 }}>
                <View style={{ width: 56, height: 56, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 16 }}>
                  <Icon name={channel?.kind === "dm" ? "At" : "Hash"} size={24} color={color.paper} />
                </View>
                <Text style={{ fontFamily: font.display, fontSize: 21, color: color.ink }}>{channel?.kind === "dm" ? `You and ${channel.name}` : `#${channel?.name ?? ""}`}</Text>
                <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3, textAlign: "center", maxWidth: 260 }}>{channel?.kind === "dm" ? "Only the two of you can read this." : "Everyone in the workspace can read this channel."}</Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={messages === null ? <ActivityIndicator style={{ marginTop: 40 }} color={color.forest700} /> : undefined}
          renderItem={({ item: m, index: i }) => {
            const older = list[i + 1];
            const newer = list[i - 1];
            const newDay = !older || dayLabel(older.createdAt) !== dayLabel(m.createdAt);
            const grouped = Boolean(older && !newDay && older.author === m.author && older.kind === "text" && m.kind === "text" && !m.replyTo && new Date(m.createdAt).getTime() - new Date(older.createdAt).getTime() < 5 * 60e3);
            const mine = m.author === me;
            const kit = kitFor(m.author ?? "nobody");
            const person = m.author ? byId.get(m.author) : undefined;
            const replied = m.replyTo ? messages?.find((x) => x.id === m.replyTo) : undefined;
            const rx = reactions[m.id] ?? [];
            const enter = i === 0 && newer === undefined ? (mine ? SlideInRight : SlideInLeft).duration(260).easing(Easing.out(Easing.cubic)) : undefined;

            return (
              <View>
                {newDay && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 12 }}>
                    <View style={{ flex: 1, height: 1, backgroundColor: color.sand300 }} />
                    <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.ink3, textTransform: "uppercase" }}>{dayLabel(m.createdAt)}</Text>
                    <View style={{ flex: 1, height: 1, backgroundColor: color.sand300 }} />
                  </View>
                )}
                {m.kind === "command" ? (
                  <Animated.View entering={enter ? FadeIn.duration(220) : undefined} style={{ flexDirection: mine ? "row-reverse" : "row", alignItems: "center", gap: 8, alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "88%", marginVertical: 6, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderColor: color.sand300, backgroundColor: color.sand100, borderRadius: 12 }}>
                    <Icon name="Terminal" size={15} color={color.forest700} />
                    <View style={{ flexShrink: 1, alignItems: mine ? "flex-end" : "flex-start" }}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 12.5, color: color.ink2 }}>
                        {mine ? "You" : firstName(person?.name ?? "Someone")} <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3 }}>{clockOf(m.createdAt)}</Text>
                      </Text>
                      <Rich text={m.body} me={me} index={index} tickets={tickets} ink={color.ink} onTicket={openTicket} chip={color.forest50} />
                    </View>
                  </Animated.View>
                ) : (
                  <Animated.View entering={enter} style={{ flexDirection: mine ? "row-reverse" : "row", alignItems: "flex-start", gap: 8, paddingTop: grouped ? 3 : 12 }}>
                    {!mine && channel?.kind !== "dm" && <View style={{ width: 32 }}>{!grouped && <Square person={asPerson(person)} size={32} />}</View>}
                    <View style={{ maxWidth: "80%", alignItems: mine ? "flex-end" : "flex-start" }}>
                      {!grouped && (
                        <View style={{ flexDirection: mine ? "row-reverse" : "row", alignItems: "baseline", gap: 6, marginBottom: 3, paddingHorizontal: 2 }}>
                          {channel?.kind !== "dm" && (
                            <Text style={{ fontFamily: font.uiSemibold, fontSize: 12.5, color: kit.bg === color.sand400 ? color.ink : kit.bg }}>
                              {mine ? "You" : (person?.name ?? "Former member")}
                            </Text>
                          )}
                          <Text style={{ fontFamily: font.mono, fontSize: 9.5, color: color.ink3 }}>{clockOf(m.createdAt)}</Text>
                        </View>
                      )}
                      <Pressable onLongPress={() => !m.deletedAt && (void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium), setActing(m))} delayLongPress={280}>
                        {!grouped && (
                          <Svg width={8} height={8} style={{ position: "absolute", top: 0, [mine ? "right" : "left"]: -7 }}>
                            <Polygon points={mine ? "0,0 8,0 0,8" : "0,0 8,0 8,8"} fill={m.deletedAt ? color.sand300 : kit.bg} />
                          </Svg>
                        )}
                        <View style={{ backgroundColor: m.deletedAt ? color.sand300 : kit.bg, paddingHorizontal: m.files.some((f) => f.kind !== "audio") && !m.body ? 4 : 12, paddingVertical: m.files.some((f) => f.kind !== "audio") && !m.body ? 4 : 9, gap: 6, borderRadius: 16 }}>
                          {m.replyTo && (
                            <View style={{ borderLeftWidth: 3, borderLeftColor: kit.fg, backgroundColor: "rgba(0,0,0,0.14)", paddingHorizontal: 8, paddingVertical: 5, marginHorizontal: m.body ? 0 : 6, marginTop: m.body ? 0 : 6, borderRadius: 7 }}>
                              <Text style={{ fontFamily: font.uiSemibold, fontSize: 11.5, color: kit.fg }}>{replied?.author === me ? "You" : firstName(byId.get(replied?.author ?? "")?.name ?? "Earlier")}</Text>
                              <Text numberOfLines={2} style={{ fontFamily: font.ui, fontSize: 12.5, color: kit.fg, opacity: 0.85 }}>
                                {replied ? (replied.deletedAt ? "Message deleted" : replied.body || (replied.files[0]?.kind === "audio" ? "🎙 Voice note" : "📎 Attachment")) : "An earlier message"}
                              </Text>
                            </View>
                          )}
                          {m.deletedAt ? (
                            <Text style={{ fontFamily: font.ui, fontStyle: "italic", fontSize: 14, color: color.ink3 }}>Message deleted</Text>
                          ) : (
                            <>
                              {m.files.length > 0 && <Files files={m.files} urls={urls} kit={kit} onImage={(items, index) => setPhotos({ items, index })} onVideo={setVideo} />}
                              {m.body ? (
                                <View style={{ paddingHorizontal: m.files.length ? 6 : 0, paddingBottom: m.files.length ? 4 : 0 }}>
                                  <Rich text={m.body} me={me} index={index} tickets={tickets} ink={kit.fg} onTicket={openTicket} />
                                  {mentioned(m.body).length > 0 && (
                                    <View style={{ gap: 5, marginTop: 7 }}>
                                      {mentioned(m.body).map((t) => (
                                        <TicketStub key={t.id} t={t} onPress={() => openTicket(t)} />
                                      ))}
                                    </View>
                                  )}
                                  {m.editedAt && <Text style={{ fontFamily: font.mono, fontSize: 9.5, color: kit.fg, opacity: 0.7, marginTop: 2 }}>edited</Text>}
                                </View>
                              ) : null}
                            </>
                          )}
                        </View>
                      </Pressable>
                      {rx.length > 0 && (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 4, justifyContent: mine ? "flex-end" : "flex-start" }}>
                          {rx.map((r) => {
                            const on = r.users.includes(me);
                            return (
                              <Animated.View key={r.emoji} entering={ZoomIn.duration(180)}>
                                <Pressable onPress={() => void react(m, r.emoji)} accessibilityLabel={`${r.emoji} ${r.users.length}`} style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 26, paddingHorizontal: 7, borderWidth: 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest50 : color.paper, borderRadius: 8 }}>
                                  <Text style={{ fontSize: 13 }}>{r.emoji}</Text>
                                  <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: on ? color.forest800 : color.ink2 }}>{r.users.length}</Text>
                                </Pressable>
                              </Animated.View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  </Animated.View>
                )}
              </View>
            );
          }}
        />

        {typingNames.length > 0 && (
          <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 4 }}>
            <View style={{ flexDirection: "row", gap: 3 }}>
              {[0, 1, 2].map((i) => (
                <Dot key={i} i={i} />
              ))}
            </View>
            <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>{typingNames.join(", ")} typing…</Text>
          </Animated.View>
        )}

        {/* Mention a ticket */}
        {ticketPicker && <TicketPicker tickets={[...tickets.values()]} me={me} onPick={insertTicket} onClose={() => setTicketPicker(false)} />}

        {/* Suggestions above the composer */}
        {suggestions.length > 0 && !ticketPicker && (
          <Animated.View entering={FadeInDown.duration(160)} style={{ marginHorizontal: 10, marginBottom: 4, borderWidth: 1, ...frostedPaper, maxHeight: 240, borderRadius: 16, overflow: "hidden" }}>
            <ScrollView keyboardShouldPersistTaps="always">
              {suggestions.map((s) => (
                <Pressable key={s.key} onPress={() => apply(s)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: color.sand200 }, pressed && { backgroundColor: color.forest50 }]}>
                  {s.person ? (
                    <Square person={asPerson(s.person)} size={28} />
                  ) : s.desk ? (
                    <View style={{ width: 10, height: 10, backgroundColor: DESKS[s.desk as keyof typeof DESKS]?.kit.bg ?? color.forest700, borderRadius: 3 }} />
                  ) : (
                    <Icon name="Terminal" size={18} color={color.forest700} />
                  )}
                  <Text style={{ fontFamily: s.person ? font.uiSemibold : font.monoMedium, fontSize: 14, color: color.ink }}>
                    {s.title}
                  </Text>
                  {s.hint && (
                    <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                      {s.hint}
                    </Text>
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </Animated.View>
        )}

        {/* Composer */}
        <View style={{ backgroundColor: "rgba(255,253,249,0.9)", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", boxShadow: "0px -10px 26px -18px rgba(16,36,31,0.35)", paddingBottom: insets.bottom, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
          {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach, paddingHorizontal: 14, paddingTop: 8 }}>{error}</Text>}
          {(replyTo || editing) && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingTop: 8 }}>
              <View style={{ width: 3, height: 32, backgroundColor: replyTo?.author ? kitFor(replyTo.author).bg : color.forest700, borderRadius: 1.5 }} />
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>
                {editing ? "Editing your message" : `Replying to ${replyTo?.author === me ? "yourself" : firstName(byId.get(replyTo?.author ?? "")?.name ?? "")}: ${replyTo?.body || "attachment"}`}
              </Text>
              <Pressable onPress={() => (setReplyTo(null), editing && (setEditing(null), setDraft("")))} hitSlop={10} accessibilityLabel="Cancel">
                <Icon name="Close" size={16} color={color.ink3} />
              </Pressable>
            </View>
          )}
          {pending.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 10, paddingTop: 8 }}>
              {pending.map((p) => (
                <Animated.View key={p.id} entering={ZoomIn.duration(180)} style={{ width: 70, height: 70, backgroundColor: color.sand200, borderRadius: 16, overflow: "hidden" }}>
                  {p.local.kind === "image" ? <Image source={{ uri: p.local.uri }} style={{ width: 70, height: 70 }} contentFit="cover" /> : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.forest950 }}><Icon name="Play" size={20} color={color.sand400} /></View>}
                  {p.state === "uploading" && <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10,33,28,0.35)" }}><ActivityIndicator color={color.paper} /></View>}
                  {p.state === "failed" && <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(178,40,30,0.85)" }}><Text style={{ fontFamily: font.uiSemibold, fontSize: 10, color: color.paper, textAlign: "center" }}>Failed</Text></View>}
                  <Pressable onPress={() => setPending((ps) => ps.filter((x) => x.id !== p.id))} hitSlop={8} accessibilityLabel="Remove" style={{ position: "absolute", top: 2, right: 2, width: 20, height: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10,33,28,0.8)", borderRadius: 6 }}>
                    <Icon name="Close" size={11} color={color.paper} />
                  </Pressable>
                </Animated.View>
              ))}
            </ScrollView>
          )}

          {recording ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10 }}>
              <View style={{ width: 10, height: 10, backgroundColor: color.breach, borderRadius: 3 }} />
              <Text style={{ fontFamily: font.monoMedium, fontSize: 16, color: color.breach }}>{mmss(rec.durationMillis)}</Text>
              <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>Recording · up to 3:00</Text>
              <Pressable onPress={() => void stopVoice(false)} style={{ height: 44, paddingHorizontal: 14, justifyContent: "center", borderWidth: 1, borderColor: color.sand300, borderRadius: 12 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink2 }}>Cancel</Text>
              </Pressable>
              <Pressable onPress={() => void stopVoice(true)} accessibilityLabel="Send voice note" style={{ width: 46, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 15 }}>
                <Icon name="Send" size={20} color={color.paper} />
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, padding: 8 }}>
              <Pressable onPress={() => (setAttach(true), setEmoji(false))} accessibilityLabel="Attach a photo or video" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.sand300, borderRadius: 14 }}>
                <Icon name="Plus" size={20} color={color.forest700} />
              </Pressable>
              <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 16, overflow: "hidden" }}>
                <TextInput
                  ref={input}
                  value={draft}
                  onChangeText={onText}
                  onSelectionChange={(e) => setCaret(e.nativeEvent.selection.start)}
                  placeholder={channel ? `Message ${channel.kind === "dm" ? channel.name.split(" ")[0] : `#${channel.name}`} · @ · # · /` : "Message"}
                  placeholderTextColor="#9aa39f"
                  multiline
                  maxLength={4000}
                  style={{ flex: 1, minHeight: 42, maxHeight: 130, paddingHorizontal: 10, paddingVertical: 10, fontFamily: font.ui, fontSize: 15.5, color: color.ink }}
                />
                <Pressable onPress={() => (setEmoji((v) => !v), setAttach(false))} accessibilityLabel="Emoji" style={{ width: 40, height: 42, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 19 }}>🙂</Text>
                </Pressable>
              </View>
              {hasContent ? (
                <Pressable onPress={() => void send()} disabled={sending} accessibilityLabel={editing ? "Save" : "Send"} style={({ pressed }) => [{ width: 46, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 15 }, (pressed || sending) && { opacity: 0.8 }]}>
                  {sending ? <ActivityIndicator color={color.paper} /> : <Icon name={editing ? "Check" : "Send"} size={20} color={color.paper} />}
                </Pressable>
              ) : (
                <Pressable onPress={() => void startVoice()} accessibilityLabel="Record a voice note" style={({ pressed }) => [{ width: 46, height: 46, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 15 }, pressed && { opacity: 0.85 }]}>
                  <Icon name="Mic" size={20} color={color.paper} />
                </Pressable>
              )}
            </View>
          )}

          {emoji && (
            <Animated.View entering={FadeInDown.duration(180)} style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingBottom: 8 }}>
              {EMOJIS.map((e) => (
                <Pressable key={e} onPress={() => (setDraft((d) => d.slice(0, caret) + e + d.slice(caret)), setCaret((c) => c + e.length))} style={{ width: "12.5%", height: 42, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 22 }}>{e}</Text>
                </Pressable>
              ))}
            </Animated.View>
          )}
          {attach && (
            <Animated.View entering={FadeInDown.duration(180)} style={{ flexDirection: "row", gap: 8, paddingHorizontal: 10, paddingBottom: 10 }}>
              {([
                ["Camera", "Camera", true],
                ["Photos & videos", "Overview", false],
              ] as const).map(([label, icon, cam]) => (
                <Pressable key={label} onPress={() => void pickMedia(cam)} style={({ pressed }) => [{ flex: 1, height: 64, alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 16 }, pressed && { backgroundColor: color.forest50 }]}>
                  <Icon name={icon} size={20} color={color.forest700} />
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>{label}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => (setAttach(false), setEmoji(false), setTicketPicker(true))} accessibilityLabel="Mention a ticket" style={({ pressed }) => [{ flex: 1, height: 64, alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 16 }, pressed && { backgroundColor: color.forest50 }]}>
                <Icon name="Hash" size={20} color={color.forest700} />
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>Ticket</Text>
              </Pressable>
            </Animated.View>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Long-press actions */}
      <Modal visible={Boolean(acting)} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setActing(null)}>
        <Animated.View entering={FadeIn.duration(160)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.45)" }}>
          <Pressable style={{ flex: 1 }} onPress={() => setActing(null)} accessibilityLabel="Close" />
        </Animated.View>
        <View style={{ flex: 1, justifyContent: "flex-end" }} pointerEvents="box-none">
          {acting && (
            <Animated.View entering={SlideInDown.duration(260).easing(Easing.out(Easing.cubic))} exiting={SlideOutDown.duration(180)} style={{ backgroundColor: "#f6f1e7", paddingBottom: insets.bottom + 12, borderTopLeftRadius: 28, borderTopRightRadius: 28, boxShadow: "0px -18px 40px -20px rgba(10,33,28,0.5)" }}>
              <View style={{ alignSelf: "center", width: 42, height: 5, borderRadius: 3, backgroundColor: "rgba(16,36,31,0.18)", marginTop: 10 }} />
              <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 }}>
                {QUICK_REACTIONS.map((e) => (
                  <Pressable key={e} onPress={() => (void react(acting, e), setActing(null))} style={({ pressed }) => [glass, { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" }, (reactions[acting.id] ?? []).find((r) => r.emoji === e)?.users.includes(me) && { backgroundColor: color.forest50, borderColor: color.forest700, borderWidth: 1.5, borderRadius: 16, overflow: "hidden" }, pressed && { transform: [{ scale: 1.15 }] }]}>
                    <Text style={{ fontSize: 24 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
              {(
                [
                  { key: "ticket", label: "Add to a ticket", show: !acting.deletedAt && ticketable(acting.files).length > 0 },
                  { key: "reply", label: "Reply", show: true },
                  { key: "copy", label: "Copy text", show: Boolean(acting.body) },
                  { key: "edit", label: "Edit", show: acting.author === me && acting.kind === "text" && Boolean(acting.body) },
                  { key: "delete", label: "Delete", show: acting.author === me, danger: true },
                ] as { key: Action; label: string; show: boolean; danger?: boolean }[]
              )
                .filter((a) => a.show)
                .map((a, i, shown) => (
                  <Pressable
                    key={a.label}
                    onPress={() => doAction(a.key, acting)}
                    style={({ pressed }) => [
                      { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, marginHorizontal: 12, backgroundColor: "rgba(255,253,249,0.82)", borderColor: "rgba(16,36,31,0.06)", borderWidth: 1, borderTopWidth: i ? 0 : 1, borderRadius: 16 },
                      i === 0 && { borderTopLeftRadius: 18, borderTopRightRadius: 18 },
                      i === shown.length - 1 && { borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
                      pressed && { backgroundColor: color.forest50 },
                    ]}
                  >
                    {a.key === "ticket" && (
                      <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: color.forest700, alignItems: "center", justifyContent: "center" }}>
                        <Icon name="Ticket" size={16} color={color.paper} />
                      </View>
                    )}
                    <View style={{ flex: 1, paddingVertical: 10 }}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 15.5, color: a.danger ? color.breach : color.ink }}>{a.label}</Text>
                      {a.key === "ticket" && <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3, marginTop: 1 }}>{cap(filesWords(acting.files))}</Text>}
                    </View>
                    {i < shown.length - 1 && <View style={{ position: "absolute", left: 16, right: 16, bottom: 0, height: 1, backgroundColor: "rgba(16,36,31,0.07)" }} />}
                  </Pressable>
                ))}
            </Animated.View>
          )}
        </View>
      </Modal>

      {/* Add photos and voice notes to a ticket */}
      {adding && orgId && (
        <AddToTicketSheet
          orgId={orgId}
          me={me}
          files={adding.files}
          urls={urls}
          tickets={[...tickets.values()]}
          suggested={adding.suggested}
          onClose={() => setAdding(null)}
          onOpen={(t) => {
            setAdding(null);
            router.push({ pathname: "/ticket/[id]", params: { id: t.id } });
          }}
          onAdded={(t, what) => {
            // Everyone in the conversation sees where they went.
            if (!id) return;
            void sendMessage(supabase, { orgId, channelId: id, body: `added ${what} to @SNG-${t.number}`, kind: "command" }).then((res) => {
              if ("error" in res) return;
              setMessages((prev) => (prev?.some((x) => x.id === res.message.id) ? prev : [...(prev ?? []), res.message]));
            });
          }}
        />
      )}

      {/* Photo and video viewers */}
      <TicketPeek ticket={peek} me={me} people={byId} onClose={() => setPeek(null)} onOpen={viewTicket} />

      <Modal visible={Boolean(photos)} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setPhotos(null)}>
        {photos && <PhotoViewer items={photos.items} start={photos.index} onClose={() => setPhotos(null)} />}
      </Modal>
      <Modal visible={Boolean(video)} animationType="fade" statusBarTranslucent onRequestClose={() => setVideo(null)}>
        {video && <VideoSheet url={video} onClose={() => setVideo(null)} />}
      </Modal>
    </View>
    </TranscriptsContext.Provider>
  );
}
