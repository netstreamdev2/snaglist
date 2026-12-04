import { goBack } from "@/lib/nav";
import * as Haptics from "@/lib/haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PhotoTray, VoiceNote, VoiceRecorder } from "@/components/attachments";
import { PersonSelect } from "@/components/person-select";
import { CategoryGrid, PriorityMeter } from "@/components/pickers";
import { TicketShape } from "@/components/tickets";
import { Button, Icon, T, type IconName } from "@/components/ui";
import { attachFile, createTicket, loadDirectory, loadTicketSetup, loadTickets, type LocalFile, type Person } from "@/lib/data";
import { ClientPicker } from "@/components/client-picker";
import { TitleSuggestions } from "@/components/title-suggest";
import { guessPriority, ticketWords, type PastTicket, type TicketSuggestion } from "@/lib/ticket-suggest";
import { loadClients, NO_WHERE, primaryContact, type Client, type Where } from "@/lib/clients";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { code, DESKS, duration, isOpen, PRIORITY, type Desk, type Priority, type Ticket } from "@/lib/tickets";

const DESK_ICON: Record<Desk, IconName> = { support: "Headset", field: "HardHat", dev: "Terminal" };
/** A sensible first category for each desk (you can change it). */
const DESK_CATEGORY: Record<Desk, string> = { support: "Incident", field: "Installation", dev: "Problem" };

function Section({ label, children, delay = 0, hint }: { label: string; children: React.ReactNode; delay?: number; hint?: string }) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(340)} style={{ gap: 7 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <T v="label">{label}</T>
        {hint ? (
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </Animated.View>
  );
}

function Input({ multiline, onFocus, ...p }: React.ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      {...p}
      multiline={multiline}
      onFocus={(e) => {
        setFocus(true);
        onFocus?.(e);
      }}
      onBlur={() => setFocus(false)}
      placeholderTextColor="#9aa39f"
      style={{ minHeight: multiline ? 96 : 50, borderWidth: 1, borderColor: focus ? color.forest700 : color.sand300, backgroundColor: color.paper, paddingHorizontal: 12, paddingVertical: 12, fontFamily: font.ui, fontSize: 16, color: color.ink, textAlignVertical: multiline ? "top" : "center" }}
    />
  );
}

export default function NewTicket() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";
  const isAdmin = viewer?.role === "admin";
  const [desk, setDesk] = useState<Desk>("support");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [priority, setPriority] = useState<Priority>("medium");
  const { client: startClient } = useLocalSearchParams<{ client?: string }>();
  const [where, setWhere] = useState<Where>(NO_WHERE);
  const [clients, setClients] = useState<Client[]>([]);
  const [details, setDetails] = useState("");
  const [team, setTeam] = useState<string[]>([]);
  const [lead, setLead] = useState<string | null>(null);
  const [photos, setPhotos] = useState<LocalFile[]>([]);
  const [voices, setVoices] = useState<LocalFile[]>([]);
  const [setup, setSetup] = useState<{ categories: string[]; minutes: Record<Priority, number> } | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [load, setLoad] = useState<Map<string, number>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logged, setLogged] = useState<{ number: number; uploading: number } | null>(null);
  const [now] = useState(() => Date.now());
  const [earlier, setEarlier] = useState<Ticket[]>([]);
  const scroller = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!orgId) return;
    let live = true;
    void loadClients(orgId).then((c) => {
      if (!live) return;
      setClients(c);
      // "Log a call for them" from a client's screen starts with that client picked.
      const first = c.find((x) => x.id === startClient);
      if (first) setWhere((w) => (w.clientId || w.newClient ? w : { ...NO_WHERE, clientId: first.id, siteId: first.sites.length === 1 ? first.sites[0]!.id : null, contactId: primaryContact(first)?.id ?? null }));
    });
    Promise.all([loadTicketSetup(orgId), loadDirectory(orgId), loadTickets(orgId)]).then(([s, d, t]) => {
      if (!live) return;
      setSetup(s);
      setPeople([...d.values()]);
      const counts = new Map<string, number>();
      for (const x of t) if (isOpen(x)) for (const id of x.assignees) counts.set(id, (counts.get(id) ?? 0) + 1);
      setLoad(counts);
      setEarlier(t);
      setCategory((c) => c ?? (s.categories.includes(DESK_CATEGORY.support) ? DESK_CATEGORY.support : (s.categories[0] ?? null)));
    });
    return () => {
      live = false;
    };
  }, [orgId, startClient]);

  // Smart suggestions from earlier tickets, and a priority that follows the category and title until picked by hand.
  const past: PastTicket[] = earlier.map((t) => ({ number: t.number, title: t.title, desk: t.desk, priority: t.priority, category: t.category, client: t.client, clientId: t.clientId, open: isOpen(t) }));
  const clientName = clients.find((c) => c.id === where.clientId)?.name ?? (where.newClient.trim() || null);
  const [picked, setPicked] = useState<TicketSuggestion | null>(null);
  const [touched, setTouched] = useState(false);
  const [autoWhy, setAutoWhy] = useState<string | null>(null);
  const follow = (nextTitle: string, nextCategory: string | null) => {
    if (touched) return;
    const g = guessPriority(past, { title: nextTitle, category: nextCategory });
    if (g && g.level !== priority) {
      setPriority(g.level);
      setAutoWhy(g.why);
    }
  };
  const typeTitle = (v: string) => {
    setTitle(v);
    follow(v, category);
  };
  const pickCategory = (c: string | null) => {
    setCategory(c);
    follow(title, c);
  };
  const pickPriority = (p: Priority) => {
    setPriority(p);
    setTouched(true);
    setAutoWhy(null);
  };
  const usePast = (s: TicketSuggestion) => {
    setPicked(s);
    setTitle(s.title);
    setDesk(s.desk);
    if (s.category && setup?.categories.includes(s.category)) setCategory(s.category);
    if (!touched && s.priority in PRIORITY) {
      setPriority(s.priority as Priority);
      setAutoWhy(`like the ${s.count} earlier “${s.title}” ${s.count === 1 ? "ticket" : "tickets"}`);
    }
  };
  const pickedShows = picked && ticketWords(title).join(" ") === picked.key ? picked : null;

  function pickDesk(d: Desk) {
    void Haptics.selectionAsync();
    setDesk(d);
    // Follow the desk with a sensible category, unless you've already chosen something else.
    if (setup && (category === null || Object.values(DESK_CATEGORY).includes(category)) && setup.categories.includes(DESK_CATEGORY[d])) pickCategory(DESK_CATEGORY[d]);
  }

  async function submit() {
    if (!orgId || busy) return;
    if (!category) {
      setError("Choose a category.");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await createTicket({ orgId, title, details, desk, priority, category, where, team, lead });
    if ("error" in r) {
      setBusy(false);
      setError(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (r.warning) setError(r.warning);
    const files = [...photos, ...voices];
    setLogged({ number: r.number, uploading: files.length });
    const problems: string[] = [];
    for (const f of files) {
      const err = await attachFile(orgId, r.id, f);
      if (err) problems.push(err);
      setLogged((l) => (l ? { ...l, uploading: l.uploading - 1 } : l));
    }
    setTimeout(() => router.replace({ pathname: "/ticket/[id]", params: { id: r.id } }), problems.length ? 1800 : 900);
    if (problems.length) setError(`${problems[0]} You can add it again from the ticket.`);
  }

  const reveal = () => setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 200);
  const minutes = (p: Priority) => setup?.minutes[p] ?? PRIORITY[p].minutes;

  return (
    <View style={{ flex: 1, backgroundColor: color.sand200, paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 12 }}>
        <Pressable onPress={() => goBack()} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.sand300, backgroundColor: color.paper }}>
          <Icon name="Close" size={18} color={color.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1}>
            Logged by {viewer?.firstName ?? "you"}
          </T>
          <Text style={{ fontFamily: font.display, fontSize: 24, color: color.ink }}>
            New <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>ticket.</Text>
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }}>
          <Section label="Desk">
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(Object.keys(DESKS) as Desk[]).map((d) => {
                const on = desk === d;
                const k = DESKS[d].kit;
                return (
                  <Pressable key={d} onPress={() => pickDesk(d)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flex: 1, height: 72, padding: 10, justifyContent: "space-between", borderWidth: 1, borderColor: on ? k.bg : color.sand300, backgroundColor: on ? k.bg : color.paper }}>
                    <Icon name={DESK_ICON[d]} size={22} color={on ? k.fg : k.bg} />
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: font.uiBlack, fontSize: 14, letterSpacing: 0.3, textTransform: "uppercase", color: on ? k.fg : color.ink }}>
                      {DESKS[d].label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          <Section label="What's wrong?" delay={40}>
            <Input value={title} onChangeText={typeTitle} placeholder="e.g. Phones down across reception" maxLength={140} returnKeyType="next" />
            <TitleSuggestions past={past} title={title} clientId={where.clientId} clientName={clientName} picked={pickedShows ? pickedShows.key : null} onPick={usePast} ticketIdOf={(n) => earlier.find((t) => t.number === n)?.id} />
            {pickedShows && (
              <Animated.View entering={FadeIn.duration(200)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="Check" size={14} color={color.forest700} />
                <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>
                  Set like the {pickedShows.count} earlier {pickedShows.count === 1 ? "ticket" : "tickets"}. Change anything below.
                </Text>
              </Animated.View>
            )}
          </Section>

          <Section label="Category" delay={80}>
            <CategoryGrid categories={setup?.categories ?? []} value={category} onChange={pickCategory} />
          </Section>

          <Section label="Priority" hint="tap or slide · sets the SLA clock" delay={120}>
            <PriorityMeter value={priority} onChange={pickPriority} minutes={minutes} start={now} />
            {autoWhy && !touched && (
              <Animated.View key={priority + autoWhy} entering={FadeInDown.duration(240)} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                <Animated.View entering={ZoomIn.duration(300)} style={{ width: 10, height: 10, marginTop: 4, backgroundColor: PRIORITY[priority].tone }} />
                <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12.5, lineHeight: 18, color: color.ink3 }}>
                  Set to <Text style={{ fontFamily: font.uiBold, color: PRIORITY[priority].tone }}>{PRIORITY[priority].label}</Text> for you: {autoWhy}. Slide to change it.
                </Text>
              </Animated.View>
            )}
          </Section>

          <Section label="Who it's for" hint="optional" delay={160}>
            <ClientPicker isAdmin={isAdmin} clients={clients} value={where} onChange={setWhere} onFocusInput={reveal} />
          </Section>

          <Section label="Details" delay={200}>
            <Input value={details} onChangeText={setDetails} placeholder="What the customer said, what you've tried" multiline maxLength={4000} onFocus={reveal} />
          </Section>

          <Section label="Photos" hint={photos.length ? `${photos.length} added` : "show the problem"} delay={240}>
            <PhotoTray photos={photos} onChange={setPhotos} onError={setError} />
          </Section>

          <Section label="Voice note" hint="explain it quickly" delay={280}>
            <View style={{ gap: 6 }}>
              {voices.map((v, i) => (
                <VoiceNote key={v.uri} uri={v.uri} durationMs={v.durationMs ?? null} onRemove={() => setVoices(voices.filter((_, j) => j !== i))} />
              ))}
              {voices.length < 3 && <VoiceRecorder onDone={(f) => setVoices((vs) => [...vs, f])} onError={setError} />}
            </View>
          </Section>

          <Section label="Who's on it" hint={isAdmin ? "one or more · best fit suggested" : undefined} delay={320}>
            <PersonSelect
              people={people}
              load={load}
              desk={desk}
              value={team}
              lead={lead}
              onChange={(t, l) => {
                setTeam(t);
                setLead(l);
              }}
              me={me}
              isAdmin={isAdmin}
            />
          </Section>

          {error && (
            <Animated.View entering={FadeIn} style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", padding: 10 }}>
              <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{error}</Text>
            </Animated.View>
          )}

          <Button label={busy ? "Logging…" : "Log ticket"} icon="Check" onPress={submit} disabled={busy || title.trim().length < 3 || !category} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Logged: the ticket stamp pops in with its new number while files upload */}
      {logged !== null && (
        <Animated.View entering={FadeIn.duration(180)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.55)", alignItems: "center", justifyContent: "center" }}>
          <Animated.View entering={ZoomIn.duration(260)}>
            <View style={{ width: 250, height: 140, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-4deg" }] }}>
            <TicketShape width={250} height={140} fill={color.paper} notch={14} />
            <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1.4, color: color.ink3 }}>LOGGED</Text>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 30, color: color.forest700, marginTop: 4 }}>{code(logged.number)}</Text>
            <Text numberOfLines={1} style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3, marginTop: 2 }}>
              {logged.uploading > 0 ? `Uploading ${logged.uploading} file${logged.uploading === 1 ? "" : "s"}…` : `${PRIORITY[priority].label} · SLA ${duration(minutes(priority))}`}
            </Text>
            </View>
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}
