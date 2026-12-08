import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SignaturePad } from "@/components/signature-pad";
import { Button, Icon, ScreenHeader } from "@/components/ui";
import { loadDirectory, loadTicket } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { goBack } from "@/lib/nav";
import { useAuth } from "@/lib/session";
import { contactName, signOff } from "@/lib/signoff";
import { color, font } from "@/lib/theme";
import { code, DESKS, type Ticket } from "@/lib/tickets";
import { glassBackdrop } from "@/components/glass";

/*
 * Client sign-off on site, on the technician's phone.
 *   1. The technician says what was done (the resolution).
 *   2. "Hand to the client": a clean screen for them: who we are, the job,
 *      what was done, who did it, today's date. They type their name, sign
 *      with a finger, and may rate the job and leave a comment.
 *   3. Or, if nobody can sign: say why (nobody there, refused, on paper).
 * Confirming records the sign-off and closes the job in one go.
 */

type Step = "work" | "client" | "why" | "done";
const STARS = ["Poor", "Fair", "Good", "Very good", "Excellent"];
const WHY = ["Nobody there to sign", "Client didn't want to sign", "Signed on paper", "Signed on their own system"];

const input = { borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.86)", paddingHorizontal: 12, fontFamily: font.ui, fontSize: 16, color: color.ink, borderRadius: 12 } as const;
const today = () => new Date().toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export default function SignOff() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const { id, resolution: given } = useLocalSearchParams<{ id: string; resolution?: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [team, setTeam] = useState<string[]>([]);
  const [step, setStep] = useState<Step>("work");
  const [resolution, setResolution] = useState(given ?? "");
  const [name, setName] = useState("");
  const [contact, setContact] = useState<string | null>(null);
  const [signature, setSignature] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);

  useEffect(() => {
    if (!id || !orgId) return;
    let live = true;
    void Promise.all([loadTicket(id), loadDirectory(orgId)]).then(async ([r, people]) => {
      if (!live || !r.ticket) return;
      setTicket(r.ticket);
      setResolution((v) => v || r.ticket!.resolution || "");
      setTeam(r.ticket.assignees.map((a) => people.get(a)?.name ?? "").filter(Boolean));
      const caller = await contactName(r.ticket.contactId);
      if (live && caller) {
        setName((n) => n || caller);
        setContact(r.ticket.contactId);
      }
    });
    return () => {
      live = false;
    };
  }, [id, orgId]);

  const finish = async (withSignature: boolean) => {
    if (!ticket || busy) return;
    setBusy(true);
    setError(null);
    const err = await signOff(
      withSignature
        ? { ticket: ticket.id, resolution, name, contact: name.trim() ? contact : null, signature, rating, comment }
        : { ticket: ticket.id, resolution, noSignature: why },
    );
    setBusy(false);
    if (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return setError(err);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setStep("done");
  };

  if (!ticket) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader eyebrow="Sign off" title="Loading…" onBack={goBack} />
        <ActivityIndicator style={{ marginTop: 40 }} color={color.forest700} />
      </View>
    );
  }
  const desk = DESKS[ticket.desk];
  const where = [ticket.client, ticket.site].filter(Boolean).join(" · ");

  /* Done: a stamp, then back to the ticket. */
  if (step === "done") {
    return (
      <View style={{ flex: 1, backgroundColor: color.forest700, alignItems: "center", justifyContent: "center", padding: 28, gap: 18 }}>
        <Animated.View entering={ZoomIn.duration(380)} style={{ width: 92, height: 92, borderWidth: 3, borderColor: color.paper, borderRadius: 26, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-6deg" }] }}>
          <Icon name="Check" size={52} color={color.paper} />
        </Animated.View>
        <Animated.Text entering={FadeInDown.delay(180).duration(360)} style={{ fontFamily: font.display, fontSize: 34, color: color.paper, textAlign: "center" }}>
          Signed off
        </Animated.Text>
        <Animated.Text entering={FadeInDown.delay(260).duration(360)} style={{ fontFamily: font.ui, fontSize: 15, lineHeight: 22, color: "#cfe3da", textAlign: "center" }}>
          {code(ticket.number)} is closed{signature && name.trim() ? `, signed by ${name.trim()}` : ""}. Thank you.
        </Animated.Text>
        <Animated.View entering={FadeIn.delay(420).duration(300)} style={{ alignSelf: "stretch", marginTop: 12 }}>
          {/* Back to the ticket screen underneath (it refreshes itself live); open it only if we came from elsewhere. */}
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace({ pathname: "/ticket/[id]", params: { id: ticket.id } }))} style={({ pressed }) => ({ height: 52, alignItems: "center", justifyContent: "center", backgroundColor: color.paper, opacity: pressed ? 0.85 : 1, borderRadius: 16 })}>
            <Text style={{ fontFamily: font.uiBold, fontSize: 16, color: color.forest800 }}>Back to the ticket</Text>
          </Pressable>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: step === "client" ? color.paper : color.sand200, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={`Sign off · ${code(ticket.number)}`} title={step === "client" ? "Client sign-off" : step === "why" ? "No signature" : "What was done"} onBack={() => (step === "work" ? goBack() : setStep("work"))} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView scrollEnabled={!signing} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 40 }}>
          {step === "work" && (
            <Animated.View entering={FadeInDown.duration(280)} style={{ gap: 14 }}>
              <View style={{ borderLeftWidth: 4, borderLeftColor: desk.kit.bg, backgroundColor: color.paper, padding: 14, gap: 4, borderRadius: 12 }}>
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>{code(ticket.number)}</Text>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 17, color: color.ink }}>{ticket.title}</Text>
                {where ? <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink3 }}>{where}</Text> : null}
              </View>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>What did you do? The client reads this before signing.</Text>
              <TextInput value={resolution} onChangeText={setResolution} multiline maxLength={2000} placeholder="Replaced the faulty PoE switch in the server room; all 12 cameras back online and recording." placeholderTextColor="#9aa39f" style={[input, { minHeight: 120, paddingVertical: 12, textAlignVertical: "top" }]} />
              <Button label="Hand to the client" icon="ArrowRight" onPress={() => (void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium), setStep("client"))} disabled={resolution.trim().length < 3} />
              <Pressable onPress={() => setStep("why")} disabled={resolution.trim().length < 3} hitSlop={8} style={{ alignSelf: "center", opacity: resolution.trim().length < 3 ? 0.4 : 1 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink2, textDecorationLine: "underline" }}>The client can&apos;t sign</Text>
              </Pressable>
            </Animated.View>
          )}

          {step === "client" && (
            <Animated.View entering={FadeIn.duration(320)} style={{ gap: 18 }}>
              <View style={{ gap: 4 }}>
                <Text style={{ fontFamily: font.display, fontSize: 28, lineHeight: 33, color: color.ink }}>Please check the work and sign</Text>
                <Text style={{ fontFamily: font.ui, fontSize: 14, color: color.ink3 }}>{viewer?.workspace?.name} · {today()}</Text>
              </View>

              <View style={{ borderWidth: 1, borderColor: color.sand300, backgroundColor: "#fffdf8", borderRadius: 16, overflow: "hidden" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: desk.kit.bg, borderRadius: 16 }}>
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: desk.kit.fg }}>{code(ticket.number)}</Text>
                  <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 14, color: desk.kit.fg }}>{ticket.title}</Text>
                </View>
                <View style={{ padding: 14, gap: 12 }}>
                  {where ? (
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.ink3 }}>FOR</Text>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{where}</Text>
                    </View>
                  ) : null}
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.ink3 }}>WHAT WE DID</Text>
                    <Text style={{ fontFamily: font.ui, fontSize: 15.5, lineHeight: 22, color: color.ink }}>{resolution.trim()}</Text>
                  </View>
                  {team.length > 0 && (
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.ink3 }}>DONE BY</Text>
                      <Text style={{ fontFamily: font.ui, fontSize: 15, color: color.ink }}>{team.join(", ")}</Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>Your name</Text>
                <TextInput value={name} onChangeText={(v) => (setName(v), setContact(null))} maxLength={120} autoCapitalize="words" placeholder="Full name" placeholderTextColor="#9aa39f" style={[input, { height: 50 }]} />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>Signature</Text>
                <SignaturePad onChange={setSignature} onActive={setSigning} />
              </View>

              <View style={{ gap: 8 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>
                  How did we do? <Text style={{ fontFamily: font.ui, color: color.ink3 }}>optional</Text>
                </Text>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {STARS.map((label, i) => {
                    const on = rating !== null && i < rating;
                    return (
                      <Pressable key={label} onPress={() => (void Haptics.selectionAsync(), setRating(rating === i + 1 ? null : i + 1))} accessibilityLabel={`${i + 1} of 5: ${label}`} style={{ flex: 1, height: 46, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest700 : color.paper, borderRadius: 12 }}>
                        <Text style={{ fontFamily: font.monoMedium, fontSize: 16, color: on ? color.paper : color.ink2 }}>{i + 1}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {rating !== null && <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700 }}>{STARS[rating - 1]}</Text>}
                <TextInput value={comment} onChangeText={setComment} maxLength={1000} multiline placeholder="Anything you'd like to tell us (optional)" placeholderTextColor="#9aa39f" style={[input, { minHeight: 64, paddingVertical: 10, textAlignVertical: "top" }]} />
              </View>

              {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
              <Button label={busy ? "Saving…" : "Confirm and sign"} icon="Check" onPress={() => void finish(true)} disabled={busy || name.trim().length < 2 || !signature} />
              <Text style={{ fontFamily: font.ui, fontSize: 11.5, lineHeight: 16, color: color.ink3, textAlign: "center" }}>By signing you confirm the work above was done. Your name and signature are kept with this job.</Text>
            </Animated.View>
          )}

          {step === "why" && (
            <Animated.View entering={FadeInDown.duration(280)} style={{ gap: 14 }}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>Why is there no signature?</Text>
              <View style={{ gap: 6 }}>
                {WHY.map((w) => {
                  const on = why === w;
                  return (
                    <Pressable key={w} onPress={() => (void Haptics.selectionAsync(), setWhy(w))} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderWidth: 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest50 : color.paper, borderRadius: 16 }}>
                      <View style={{ width: 18, height: 18, borderWidth: 2, borderColor: on ? color.forest700 : color.sand400, alignItems: "center", justifyContent: "center", borderRadius: 6 }}>{on && <View style={{ width: 8, height: 8, backgroundColor: color.forest700, borderRadius: 2 }} />}</View>
                      <Text style={{ fontFamily: font.ui, fontSize: 15, color: color.ink }}>{w}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput value={WHY.includes(why) ? "" : why} onChangeText={setWhy} maxLength={300} placeholder="Or say what happened" placeholderTextColor="#9aa39f" style={[input, { height: 48 }]} />
              {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
              <Button label={busy ? "Saving…" : "Close without a signature"} icon="Check" onPress={() => void finish(false)} disabled={busy || why.trim().length < 3} />
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
