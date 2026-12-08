import { goBack } from "@/lib/nav";
import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LockSettings } from "@/components/lock-settings";
import { SquareSwitch } from "@/components/notify-settings";
import { Square } from "@/components/person-select";
import { Button, Icon, ScreenHeader, T, type IconName } from "@/components/ui";
import * as ImagePicker from "expo-image-picker";
import { removeAvatar, uploadAvatar, useAvatar } from "@/lib/avatars";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { kindsOn, useNotifyPrefs } from "@/lib/notify-prefs";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { setUserPref, useUserPrefs } from "@/lib/user-prefs";
import { glassBackdrop, frostedPaper } from "@/components/glass";

/*
 * Settings on the phone: the same as the console's (Settings), saved to
 * the same rows. You: profile, notifications, preferences, security. The
 * workspace: editable by its admins, shown read only to everyone else
 * (the database enforces the same).
 */

const PRIORITIES = [
  { key: "immediate", label: "Immediate", tone: "#b3261e" },
  { key: "urgent", label: "Urgent", tone: "#c2410c" },
  { key: "high", label: "High", tone: "#b45309" },
  { key: "medium", label: "Medium", tone: "#1f7a4d" },
  { key: "low", label: "Low", tone: "#2f5d8a" },
] as const;
const DEFAULT_SLA: Record<string, number> = { immediate: 60, urgent: 240, high: 480, medium: 1440, low: 4320 };
const human = (m: number) => (m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `${m / 60} h` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

type Note = { ok: boolean; text: string } | null;

/* ── Pieces ───────────────────────────────────────────────── */

function Group({ title, icon, hint, locked, children, delay = 0 }: { title: string; icon: IconName; hint?: string; locked?: string; children: ReactNode; delay?: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(320)} style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T v="label" style={{ flex: 1 }}>
          {title}
        </T>
        {locked && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, height: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 6 }}>
            <Icon name="Lock" size={11} color={color.ink3} />
            <Text style={{ fontFamily: font.mono, fontSize: 9, color: color.ink3 }}>{locked.toUpperCase()}</Text>
          </View>
        )}
      </View>
      <View style={{ ...frostedPaper, borderWidth: 1, borderRadius: 16, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.sand200 }}>
          <View style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 10 }}>
            <Icon name={icon} size={16} color={color.paper} />
          </View>
          <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>{hint}</Text>
        </View>
        {children}
      </View>
    </Animated.View>
  );
}

function Line({ label, hint, children, last }: { label: string; hint?: string; children?: ReactNode; last?: boolean }) {
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: color.sand200 }}>
      <View>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>{label}</Text>
        {hint ? <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3, marginTop: 1 }}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Segments<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <View style={{ flexDirection: "row", borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 16, overflow: "hidden" }}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <Pressable key={o.value} onPress={() => (void Haptics.selectionAsync(), onChange(o.value))} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flex: 1, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: on ? color.forest700 : "transparent", borderRadius: 12 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontFamily: font.uiSemibold, fontSize: 13, color: on ? color.paper : color.ink2 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const input = { height: 44, borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.8)", paddingHorizontal: 12, fontFamily: font.ui, fontSize: 15, color: color.ink, borderRadius: 12 } as const;

function Saved({ n }: { n: Note }) {
  if (!n) return null;
  return <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: n.ok ? color.forest700 : color.breach }}>{n.ok ? `✓ ${n.text}` : n.text}</Text>;
}

function SmallButton({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [{ height: 44, minWidth: 72, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 12 }, (disabled || busy) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
      {busy ? <ActivityIndicator color={color.paper} size="small" /> : <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: color.paper }}>{label}</Text>}
    </Pressable>
  );
}

function PhotoButton({ icon, label, onPress, disabled, busy, quiet }: { icon?: IconName; label: string; onPress: () => void; disabled?: boolean; busy?: boolean; quiet?: boolean }) {
  const ink = quiet ? color.ink2 : color.paper;
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 7, height: 42, paddingHorizontal: 13, backgroundColor: quiet ? color.sand50 : color.forest700, borderWidth: 1, borderColor: quiet ? color.sand300 : color.forest700, borderRadius: 12 }, disabled && !busy && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
      {busy ? <ActivityIndicator color={ink} size="small" /> : icon ? <Icon name={icon} size={16} color={ink} /> : null}
      <Text style={{ fontFamily: font.uiBold, fontSize: 13.5, color: ink }}>{label}</Text>
    </Pressable>
  );
}

/* ── The screen ───────────────────────────────────────────── */

type Workspace = { sla: Record<string, number>; categories: string[]; channels: { id: string; name: string; topic: string | null }[]; rate: number | null };

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { viewer, refreshViewer, signOut } = useAuth();
  const me = viewer?.id;
  const orgId = viewer?.workspace?.id;
  const isAdmin = viewer?.role === "admin";
  const prefs = useUserPrefs(me);
  const notify = useNotifyPrefs(me, isAdmin);
  const [email, setEmail] = useState("");
  const [ws, setWs] = useState<Workspace | null>(null);

  // Profile
  const [name, setName] = useState(viewer?.name ?? "");
  const [nameNote, setNameNote] = useState<Note>(null);
  const [photoNote, setPhotoNote] = useState<Note>(null);
  const hasPhoto = Boolean(useAvatar(me));
  // Security
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwNote, setPwNote] = useState<Note>(null);
  const [outNote, setOutNote] = useState<Note>(null);
  // Workspace
  const [orgName, setOrgName] = useState(viewer?.workspace?.name ?? "");
  const [orgNote, setOrgNote] = useState<Note>(null);
  const [slaDraft, setSlaDraft] = useState<Record<string, string>>({});
  const [slaNote, setSlaNote] = useState<Note>(null);
  const [cat, setCat] = useState("");
  const [catNote, setCatNote] = useState<Note>(null);
  const [chan, setChan] = useState("");
  const [chanNote, setChanNote] = useState<Note>(null);
  const [rate, setRate] = useState("");
  const [rateNote, setRateNote] = useState<Note>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [prefNote, setPrefNote] = useState<Note>(null);

  const load = useCallback(async () => {
    if (!orgId) return;
    const [{ data: auth }, sla, cats, chans, wsRow] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("sla_policies").select("priority, minutes").eq("org_id", orgId),
      supabase.from("ticket_categories").select("name").eq("org_id", orgId).order("name"),
      supabase.from("chat_channels").select("id, name, topic").eq("org_id", orgId).eq("kind", "channel").order("created_at"),
      supabase.from("workspace_settings").select("settings").eq("org_id", orgId).maybeSingle(),
    ]);
    setEmail(auth.user?.email ?? "");
    const r = (wsRow.data?.settings as { mileageRate?: number | null } | undefined)?.mileageRate ?? null;
    setWs({
      sla: Object.fromEntries((sla.data ?? []).map((x) => [x.priority as string, x.minutes as number])),
      categories: (cats.data ?? []).map((c) => c.name as string),
      channels: (chans.data ?? []).map((c) => ({ id: c.id as string, name: c.name as string, topic: (c.topic as string | null) ?? null })),
      rate: r,
    });
    setRate(r === null ? "" : String(r));
  }, [orgId]);

  // Fresh each time the screen comes into view.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const run = async (key: string, fn: () => Promise<Note>, set: (n: Note) => void) => {
    // The keyboard would cover the answer.
    Keyboard.dismiss();
    setBusy(key);
    const n = await fn();
    setBusy(null);
    set(n);
    void Haptics.notificationAsync(n?.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    if (!n?.ok) return;
    void load();
    // Your name and the workspace's show all over the app.
    void refreshViewer();
  };

  const pref = async <K extends "motion" | "startTab" | "haptics">(k: K, v: K extends "haptics" ? boolean : string) => {
    const err = await setUserPref(k, v as never);
    setPrefNote(err ? { ok: false, text: err } : { ok: true, text: "Saved. It follows you to the console too." });
  };

  // Profile photo: cropped square on the phone; the server shrinks it, the app frames it in your kit.
  const pickPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setPhotoNote({ ok: false, text: camera ? "Snaglist needs the camera for that. Allow it in Android settings." : "Snaglist needs your photos for that. Allow it in Android settings." });
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.85, cameraType: ImagePicker.CameraType.front };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const file = res.canceled ? null : res.assets[0];
    if (!file) return;
    await run(
      camera ? "photo:camera" : "photo:gallery",
      async () => {
        const err = await uploadAvatar(file);
        return err ? { ok: false, text: err } : { ok: true, text: "Your new photo is up. Your team sees it in your colours." };
      },
      setPhotoNote,
    );
  };

  if (!viewer) return null;
  const kit = kitFor(viewer.id);
  const strong = pw.length >= 10 && /[a-z]/i.test(pw) && /\d/.test(pw);
  const kinds = kindsOn(notify, isAdmin);
  const locked = isAdmin ? undefined : "Admins change these";

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Me" title="Settings" onBack={() => goBack()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 40 }}>
          {/* Profile */}
          <Group title="Profile" icon="People" hint="How you appear to everyone in the workspace.">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderBottomWidth: 1, borderBottomColor: color.sand200 }}>
              <Square person={{ id: viewer.id, name: viewer.name, role: viewer.role, title: viewer.title, management: false, joined: "" }} size={60} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontFamily: font.display, fontSize: 22, color: color.ink }}>{viewer.name}</Text>
                <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>
                  {viewer.title ?? "No job title"} · {isAdmin ? "Admin" : "User"}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ flexDirection: "row" }}>
                    <View style={{ width: 12, height: 12, backgroundColor: kit.bg, borderRadius: 4 }} />
                    <View style={{ width: 12, height: 12, backgroundColor: kit.away, borderRadius: 4 }} />
                  </View>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>Your colour: {kit.name}</Text>
                </View>
              </View>
            </View>
            <Line label="Photo" hint="A real photo of you, framed in your colours so everyone still knows it's you. Only your workspace sees it.">
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <PhotoButton icon="Camera" label="Take one" busy={busy === "photo:camera"} disabled={Boolean(busy)} onPress={() => void pickPhoto(true)} />
                <PhotoButton icon="Overview" label="From gallery" busy={busy === "photo:gallery"} disabled={Boolean(busy)} onPress={() => void pickPhoto(false)} />
                {hasPhoto && <PhotoButton label="Use initials" quiet busy={busy === "photo:off"} disabled={Boolean(busy)} onPress={() => void run("photo:off", async () => ((await removeAvatar()) ? { ok: false, text: "That didn't work. Try again." } : { ok: true, text: "Back to your initials." }), setPhotoNote)} />}
              </View>
              <Saved n={photoNote} />
            </Line>
            <Line label="Your name" hint="Shown on tickets, in chat and on the team.">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput value={name} onChangeText={setName} maxLength={80} style={[input, { flex: 1 }]} />
                <SmallButton
                  label="Save"
                  busy={busy === "name"}
                  disabled={name.trim() === viewer.name || name.trim().length < 2}
                  onPress={() =>
                    void run(
                      "name",
                      async () => {
                        const { data, error } = await supabase.from("profiles").update({ full_name: name.replace(/\s+/g, " ").trim() }).eq("id", viewer.id).select("id");
                        return error || !data?.length ? { ok: false, text: "That didn't save." } : { ok: true, text: "Saved. Your team sees it next time they open Snaglist." };
                      },
                      setNameNote,
                    )
                  }
                />
              </View>
              <Saved n={nameNote} />
            </Line>
            <Line label="Email" hint="You sign in with it. Ask an admin if it needs to change." last>
              <Text style={{ fontFamily: font.mono, fontSize: 13, color: color.ink2 }}>{email || "…"}</Text>
            </Line>
          </Group>

          {/* Notifications */}
          <Group title="Notifications" icon="Bell" hint="Tickets, chat, SLA warnings and email." delay={40}>
            <Pressable onPress={() => router.push("/notifications")} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, minHeight: 56 }, pressed && { backgroundColor: color.sand50 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>Choose what you hear about</Text>
                <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                  {kinds.on} of {kinds.total} kinds on · pop-ups {notify.popup ? "on" : "off"} · email {[notify.emailAssigned, notify.emailNew, notify.emailSla].filter(Boolean).length} of 3
                </Text>
              </View>
              <Icon name="ChevronRight" size={18} color={color.ink3} />
            </Pressable>
          </Group>

          {/* Preferences */}
          <Group title="Preferences" icon="Sliders" hint="How Snaglist behaves for you. Saved to your account." delay={80}>
            <Line label="Open on" hint="The tab Snaglist opens on.">
              <Segments value={prefs.startTab} onChange={(v) => void pref("startTab", v)} options={[{ value: "index", label: "Today" }, { value: "tickets", label: "Tickets" }, { value: "chat", label: "Chat" }]} />
            </Line>
            <Line label="Motion" hint="Follow Android's setting, or always keep animations to a minimum.">
              <Segments value={prefs.motion} onChange={(v) => void pref("motion", v)} options={[{ value: "system", label: "Follow the phone" }, { value: "reduced", label: "Always reduce" }]} />
            </Line>
            <Pressable onPress={() => void pref("haptics", !prefs.haptics)} accessibilityRole="switch" accessibilityState={{ checked: prefs.haptics }} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.sand200 }, pressed && { backgroundColor: color.sand50 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>Vibration</Text>
                <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>A small tap when you send, pick or save something.</Text>
              </View>
              <SquareSwitch on={prefs.haptics} />
            </Pressable>
            <Line label="Time zone" hint="SLA times and every clock use South African time." last>
              <Text style={{ fontFamily: font.mono, fontSize: 13, color: color.ink2 }}>Africa/Johannesburg (SAST)</Text>
            </Line>
            {prefNote && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
                <Saved n={prefNote} />
              </View>
            )}
          </Group>

          {/* App lock */}
          <Group title="App lock" icon="Lock" hint="Snaglist always locks. Choose how you open it on this phone." delay={100}>
            <LockSettings kit={kit} />
          </Group>

          {/* Security */}
          <Group title="Security" icon="Key" hint="Your password and where you're signed in." delay={120}>
            <Line label="Change password" hint="At least 10 characters, with letters and a number.">
              <TextInput value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" placeholder="New password" placeholderTextColor="#9aa39f" style={input} />
              <TextInput value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" placeholder="Type it again" placeholderTextColor="#9aa39f" style={input} />
              <SmallButton
                label="Change password"
                busy={busy === "pw"}
                disabled={!strong || !pw2}
                onPress={() =>
                  void run(
                    "pw",
                    async () => {
                      if (pw !== pw2) return { ok: false, text: "The two passwords don't match." };
                      const { error } = await supabase.auth.updateUser({ password: pw });
                      if (error) return { ok: false, text: error.message.includes("different") ? "Choose a password you haven't used here before." : "That didn't change. Try again." };
                      setPw("");
                      setPw2("");
                      return { ok: true, text: "Password changed." };
                    },
                    setPwNote,
                  )
                }
              />
              {pw.length > 0 && !strong && <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.risk }}>Use at least 10 characters, with letters and a number.</Text>}
              <Saved n={pwNote} />
            </Line>
            <Line label="Signed in elsewhere?" hint="Signs you out on every other phone and browser. You stay signed in here.">
              <Button
                label="Sign out other devices"
                tone="ghost"
                icon="Logout"
                onPress={() =>
                  void run(
                    "out",
                    async () => {
                      const { error } = await supabase.auth.signOut({ scope: "others" });
                      return error ? { ok: false, text: "That didn't work. Try again." } : { ok: true, text: "Signed out everywhere else." };
                    },
                    setOutNote,
                  )
                }
              />
              <Saved n={outNote} />
            </Line>
            <Line label="Sign out of this phone" last>
              <Button label="Sign out" tone="danger" icon="Logout" onPress={signOut} />
            </Line>
          </Group>

          {/* Workspace: only for the people who run it (admins); everyone else doesn't see it */}
          {orgId && isAdmin && (
            <Group title={viewer.workspace?.name ?? "Workspace"} icon="Building" hint={isAdmin ? "You're an admin: you can change these." : "Your admins change these; they're here for reference."} locked={locked} delay={160}>
              <Line label="Workspace name">
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <TextInput value={orgName} onChangeText={setOrgName} editable={isAdmin} maxLength={80} style={[input, { flex: 1 }, !isAdmin && { color: color.ink3 }]} />
                  {isAdmin && (
                    <SmallButton
                      label="Save"
                      busy={busy === "org"}
                      disabled={orgName.trim() === viewer.workspace?.name || orgName.trim().length < 2}
                      onPress={() =>
                        void run(
                          "org",
                          async () => {
                            const { data, error } = await supabase.from("organizations").update({ name: orgName.replace(/\s+/g, " ").trim() }).eq("id", orgId).select("id");
                            return error || !data?.length ? { ok: false, text: "That didn't save." } : { ok: true, text: "Saved." };
                          },
                          setOrgNote,
                        )
                      }
                    />
                  )}
                </View>
                <Saved n={orgNote} />
              </Line>

              <Line label="SLA times" hint="How long each priority has from when a ticket is logged. New tickets use the new time.">
                {PRIORITIES.map((p) => {
                  const minutes = ws?.sla[p.key] ?? DEFAULT_SLA[p.key]!;
                  const draft = slaDraft[p.key];
                  const hours = draft ?? String(minutes / 60);
                  return (
                    <View key={p.key} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View style={{ width: 5, height: 30, backgroundColor: p.tone, borderRadius: 2.5 }} />
                      <Text style={{ width: 88, fontFamily: font.uiSemibold, fontSize: 14, color: p.tone }}>{p.label}</Text>
                      {isAdmin ? (
                        <>
                          <TextInput value={hours} onChangeText={(t) => setSlaDraft((d) => ({ ...d, [p.key]: t.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 5) }))} keyboardType="decimal-pad" style={[input, { width: 72, textAlign: "right", fontFamily: font.monoMedium }]} />
                          <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink3 }}>hours</Text>
                          <View style={{ flex: 1 }} />
                          {draft !== undefined && Math.round(Number(draft) * 60) !== minutes && (
                            <SmallButton
                              label="Save"
                              busy={busy === `sla-${p.key}`}
                              disabled={!(Number(draft) * 60 >= 15 && Number(draft) * 60 <= 43200)}
                              onPress={() =>
                                void run(
                                  `sla-${p.key}`,
                                  async () => {
                                    const { data, error } = await supabase.from("sla_policies").update({ minutes: Math.round(Number(draft) * 60) }).eq("org_id", orgId).eq("priority", p.key).select("priority");
                                    setSlaDraft((d) => {
                                      const n = { ...d };
                                      delete n[p.key];
                                      return n;
                                    });
                                    return error || !data?.length ? { ok: false, text: "That didn't save (15 minutes to 30 days)." } : { ok: true, text: `${p.label}: ${human(Math.round(Number(draft) * 60))}.` };
                                  },
                                  setSlaNote,
                                )
                              }
                            />
                          )}
                        </>
                      ) : (
                        <Text style={{ fontFamily: font.monoMedium, fontSize: 14, color: color.ink }}>{human(minutes)}</Text>
                      )}
                    </View>
                  );
                })}
                <Saved n={slaNote} />
              </Line>

              <Line label="Ticket categories" hint={isAdmin ? "Tap ✕ to remove one no ticket uses." : "The list people pick from when they log a ticket."}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {(ws?.categories ?? []).map((c) => (
                    <View key={c} style={{ flexDirection: "row", alignItems: "center", height: 36, borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 12, overflow: "hidden" }}>
                      <Text style={{ fontFamily: font.uiMedium, fontSize: 13.5, color: color.ink, paddingHorizontal: 10 }}>{c}</Text>
                      {isAdmin && (
                        <Pressable
                          onPress={() =>
                            void run(
                              `cat-${c}`,
                              async () => {
                                const { data, error } = await supabase.from("ticket_categories").delete().eq("org_id", orgId).eq("name", c).select("name");
                                return error ? { ok: false, text: error.code === "23503" ? `Tickets use “${c}”, so it stays.` : "That didn't delete." } : data?.length ? { ok: true, text: `Removed “${c}”.` } : { ok: false, text: "Already gone." };
                              },
                              setCatNote,
                            )
                          }
                          accessibilityLabel={`Remove ${c}`}
                          style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", borderLeftWidth: 1, borderLeftColor: color.sand300 }}
                        >
                          <Icon name="Close" size={13} color={color.ink3} />
                        </Pressable>
                      )}
                    </View>
                  ))}
                </View>
                {isAdmin && (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TextInput value={cat} onChangeText={setCat} maxLength={60} placeholder="New category" placeholderTextColor="#9aa39f" style={[input, { flex: 1 }]} />
                    <SmallButton
                      label="Add"
                      busy={busy === "cat"}
                      disabled={cat.trim().length < 2}
                      onPress={() =>
                        void run(
                          "cat",
                          async () => {
                            const clean = cat.replace(/\s+/g, " ").trim();
                            const { error } = await supabase.from("ticket_categories").insert({ org_id: orgId, name: clean });
                            if (!error) setCat("");
                            return error ? { ok: false, text: error.code === "23505" ? "That category already exists." : "That didn't save." } : { ok: true, text: `Added “${clean}”.` };
                          },
                          setCatNote,
                        )
                      }
                    />
                  </View>
                )}
                <Saved n={catNote} />
              </Line>

              <Line label="Chat channels" hint="Everyone in the workspace reads these. Direct messages stay private.">
                {(ws?.channels ?? []).map((c) => (
                  <View key={c.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="Hash" size={15} color={color.forest700} />
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>{c.name}</Text>
                    <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>
                      {c.topic ?? ""}
                    </Text>
                  </View>
                ))}
                {isAdmin && (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TextInput value={chan} onChangeText={(t) => setChan(t.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 30))} placeholder="new-channel" autoCapitalize="none" placeholderTextColor="#9aa39f" style={[input, { flex: 1, fontFamily: font.monoMedium }]} />
                    <SmallButton
                      label="Open"
                      busy={busy === "chan"}
                      disabled={!/^[a-z0-9][a-z0-9-]{1,29}$/.test(chan.replace(/-+$/, ""))}
                      onPress={() =>
                        void run(
                          "chan",
                          async () => {
                            const slug = chan.replace(/^-+|-+$/g, "");
                            const { error } = await supabase.from("chat_channels").insert({ org_id: orgId, name: slug });
                            if (!error) setChan("");
                            return error ? { ok: false, text: error.code === "23505" ? `#${slug} already exists.` : "That didn't save." } : { ok: true, text: `#${slug} is open.` };
                          },
                          setChanNote,
                        )
                      }
                    />
                  </View>
                )}
                <Saved n={chanNote} />
              </Line>

              <Line label="Mileage claims" hint="The rate paid per kilometre. Trips & mileage and the exports show the amount." last>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <View style={[input, { flexDirection: "row", alignItems: "center", width: 140 }]}>
                    <Text style={{ fontFamily: font.ui, color: color.ink3 }}>R </Text>
                    <TextInput value={rate} onChangeText={(t) => setRate(t.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 6))} editable={isAdmin} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#9aa39f" style={{ flex: 1, fontFamily: font.monoMedium, fontSize: 15, color: isAdmin ? color.ink : color.ink3, textAlign: "right" }} />
                    <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}> /km</Text>
                  </View>
                  {isAdmin && (
                    <SmallButton
                      label="Save"
                      busy={busy === "rate"}
                      disabled={rate === (ws?.rate === null || ws?.rate === undefined ? "" : String(ws.rate)) || (rate !== "" && !(Number(rate) >= 0 && Number(rate) <= 100))}
                      onPress={() =>
                        void run(
                          "rate",
                          async () => {
                            const n = rate === "" ? null : Math.round(Number(rate) * 100) / 100;
                            const { error } = await supabase.rpc("save_workspace_settings", { _org: orgId, _settings: { mileageRate: n, currency: "ZAR" } });
                            return error ? { ok: false, text: "That didn't save (R0 to R100)." } : { ok: true, text: n === null ? "Cleared: claims show km only." : `R${n.toFixed(2)} per km.` };
                          },
                          setRateNote,
                        )
                      }
                    />
                  )}
                </View>
                <Saved n={rateNote} />
              </Line>
            </Group>
          )}

          <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3, textAlign: "center" }}>
            Snaglist {Constants.expoConfig?.version ?? ""} · {__DEV__ ? "development build" : "release"}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
