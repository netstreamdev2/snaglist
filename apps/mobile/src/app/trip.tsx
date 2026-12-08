import { goBack } from "@/lib/nav";
import * as Haptics from "@/lib/haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OdometerField } from "@/components/odometer-field";
import { PurposeGrid, TicketSelect } from "@/components/trip-pickers";
import { Button, Card, Icon, ScreenHeader, T } from "@/components/ui";
import { fmt, loadTickets } from "@/lib/data";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { isOn, isOpen, type Ticket } from "@/lib/tickets";
import { arriveTrip, deleteTrip, editTrip, km, lastReading, loadMyTrips, logWholeTrip, saveOdometerPhoto, startTrip, type Place, type Trip } from "@/lib/trips";
import { glassBackdrop } from "@/components/glass";

type Way = "odometer" | "photo" | "route" | "manual";
const WAYS: { key: Way; label: string; icon: "Key" | "Camera" | "Navigate" | "Plus" }[] = [
  { key: "odometer", label: "Odometer", icon: "Key" },
  { key: "photo", label: "Photo + place", icon: "Camera" },
  { key: "route", label: "Map route", icon: "Navigate" },
  { key: "manual", label: "Manual", icon: "Plus" },
];


function Field({ label, ...p }: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput {...p} placeholderTextColor="#9aa39f" style={{ minHeight: 48, borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.86)", paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 15.5, color: color.ink, borderRadius: 12 }} />
    </View>
  );
}

/** Start a trip, arrive, or fix one: odometer readings typed or scanned. */
export default function TripScreen() {
  const { mode = "start", id } = useLocalSearchParams<{ mode?: "start" | "arrive" | "edit"; id?: string }>();
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";
  const [trip, setTrip] = useState<Trip | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [last, setLast] = useState<number | null>(null);
  const [purpose, setPurpose] = useState("Site visit");
  const [client, setClient] = useState("");
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [startPhoto, setStartPhoto] = useState<string | null>(null);
  const [endPhoto, setEndPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [way, setWay] = useState<Way>("odometer");
  const [startAt, setStartAt] = useState<(Place & { at: string }) | null>(null);
  const [endAt, setEndAt] = useState<(Place & { at: string }) | null>(null);
  const [readBy, setReadBy] = useState<Trip["readBy"]>(null);
  const [manualKm, setManualKm] = useState("");

  useEffect(() => {
    if (!orgId || !me) return;
    let live = true;
    Promise.all([loadMyTrips(me), lastReading(me), loadTickets(orgId)]).then(([trips, l, t]) => {
      if (!live) return;
      setLast(l);
      setTickets(t.filter(isOpen));
      const found = id ? trips.find((x) => x.id === id) : mode === "arrive" ? trips.find((x) => !x.endedAt) : undefined;
      if (found) {
        setTrip(found);
        setPurpose(found.purpose);
        setClient(found.client ?? "");
        setNote(found.note ?? "");
        if (found.startKm !== null) setStart(String(found.startKm));
        if (found.endKm !== null) setEnd(String(found.endKm));
        if (found.routeKm !== null) setManualKm(String(found.routeKm));
      }
    });
    return () => {
      live = false;
    };
  }, [orgId, me, id, mode]);

  const startN = Number(start);
  const endN = Number(end);
  const distance = start && end && endN >= startN ? Math.round((endN - startN) * 10) / 10 : null;

  async function submit() {
    if (!orgId || busy) return;
    setBusy(true);
    setError(null);
    if (mode === "start" && way === "manual") {
      const r = await logWholeTrip({ orgId, method: "manual", km: Number(manualKm), purpose, client, ticketId, note });
      setBusy(false);
      if ("error" in r) return setError(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDone(r.trip.distanceKm ?? 0);
      setTimeout(() => goBack(), 1300);
    } else if (mode === "start") {
      if (way === "photo" && !startPhoto) {
        setBusy(false);
        return setError("Photograph the odometer to start a photo trip.");
      }
      const photo = startPhoto ? await saveOdometerPhoto(orgId, me, startPhoto) : null;
      const r = await startTrip({ orgId, purpose, client, ticketId, startKm: startN, photo, method: way === "photo" ? "photo" : "odometer", at: way === "photo" ? startAt : null, readBy: startPhoto ? readBy : "person" });
      setBusy(false);
      if ("error" in r) return setError(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      goBack();
    } else if (mode === "arrive" && trip) {
      if (!end) {
        setBusy(false);
        return setError("Enter the reading now.");
      }
      const photo = endPhoto ? await saveOdometerPhoto(orgId, me, endPhoto) : null;
      if (trip.method === "photo" && !endPhoto) {
        setBusy(false);
        return setError("Photograph the odometer now you're there.");
      }
      const r = await arriveTrip(trip.id, endN, photo, trip.method === "photo" ? endAt : null);
      setBusy(false);
      if ("error" in r) return setError(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDone(r.trip.distanceKm ?? distance ?? 0);
      setTimeout(() => goBack(), 1500);
    } else if (trip) {
      const whole = trip.method === "route" || trip.method === "manual";
      const err = await editTrip(trip.id, whole ? { routeKm: Number(manualKm), purpose, client, note } : { startKm: startN, endKm: end ? endN : undefined, purpose, client, note });
      setBusy(false);
      if (err) return setError(err);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      goBack();
    }
  }

  async function remove() {
    if (!trip) return;
    setBusy(true);
    const err = await deleteTrip(trip.id);
    setBusy(false);
    if (err) return setError(err);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    goBack();
  }

  const title = mode === "start" ? "Start a trip" : mode === "arrive" ? "I've arrived" : "Edit trip";
  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Kilometres" title={title} onBack={() => goBack()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }}>
          {mode !== "start" && trip && (
            <Animated.View entering={FadeInDown.duration(300)}>
              <Card style={{ padding: 14, gap: 4 }}>
                <T v="strong">{trip.purpose}{trip.client ? ` · ${trip.client}` : ""}</T>
                <T v="small">
                  {trip.startKm !== null ? (
                    <>
                      Set off {fmt(trip.startedAt)} at <Text style={{ fontFamily: font.monoMedium, color: color.ink }}>{km(trip.startKm)} km</Text>
                      {trip.start?.name ? ` · ${trip.start.name}` : ""}
                    </>
                  ) : (
                    <>
                      {fmt(trip.startedAt)} · <Text style={{ fontFamily: font.monoMedium, color: color.ink }}>{km(trip.routeKm ?? 0)} km</Text> {trip.method === "route" ? "by road" : "entered"}
                    </>
                  )}
                </T>
              </Card>
            </Animated.View>
          )}

          {mode === "start" && (
            <Animated.View entering={FadeInDown.duration(300)} style={{ gap: 8 }}>
              <T v="label">How do you want to log it?</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {WAYS.map((w) => {
                  const on = way === w.key;
                  return (
                    <Pressable
                      key={w.key}
                      onPress={() => (w.key === "route" ? router.replace("/trip-route") : setWay(w.key))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      style={{ width: "48.6%", flexGrow: 1, minHeight: 58, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest700 : color.paper, borderRadius: 16 }}
                    >
                      <Icon name={w.icon} size={20} color={on ? color.paper : color.forest700} />
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 14, color: on ? color.paper : color.ink }}>
                        {w.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <T v="small">
                {way === "odometer" ? "Type or scan the odometer now, and again when you arrive." : way === "photo" ? "Photograph the odometer now and when you arrive; we keep where and when each photo was taken. Detours and petrol stops count." : way === "manual" ? "Enter the kilometres yourself, e.g. for a trip you forgot to log." : ""}
              </T>
            </Animated.View>
          )}

          {(mode === "start" || mode === "edit") && (
            <Animated.View entering={FadeInDown.delay(40).duration(300)} style={{ gap: 8 }}>
              <T v="label">What&apos;s it for?</T>
              <PurposeGrid value={purpose} onChange={setPurpose} />
            </Animated.View>
          )}

          {mode === "start" && (
            <Animated.View entering={FadeInDown.delay(80).duration(300)} style={{ gap: 8 }}>
              <T v="label">For a ticket? (optional)</T>
              <TicketSelect
                tickets={tickets}
                mine={new Set(tickets.filter((t) => isOn(t, me)).map((t) => t.id))}
                value={ticketId}
                onChange={(t) => {
                  setTicketId(t?.id ?? null);
                  if (t?.client) setClient(t.client);
                }}
              />
            </Animated.View>
          )}

          {(mode === "start" || mode === "edit") && (
            <Animated.View entering={FadeInDown.delay(120).duration(300)}>
              <Field label="Client or place (optional)" value={client} onChangeText={setClient} placeholder="e.g. Marula Hotel, or the supplier" maxLength={120} />
            </Animated.View>
          )}

          {((mode === "start" && way !== "manual") || (mode === "edit" && trip?.startKm !== null)) && (
            <Animated.View entering={FadeInDown.delay(160).duration(300)}>
              <OdometerField
                label={way === "photo" ? "Photograph the odometer as you set off" : "Odometer when you set off"}
                value={start}
                onChange={setStart}
                hint={last !== null && mode === "start" ? { label: "Last trip ended at", value: last } : undefined}
                onPhoto={setStartPhoto}
                withLocation={mode === "start" && way === "photo"}
                onPlace={setStartAt}
                onReadBy={setReadBy}
              />
            </Animated.View>
          )}

          {((mode === "start" && way === "manual") || (mode === "edit" && (trip?.method === "route" || trip?.method === "manual"))) && (
            <Animated.View entering={FadeInDown.delay(160).duration(300)}>
              <Field label="Kilometres" value={manualKm} onChangeText={(t) => setManualKm(t.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 7))} keyboardType="decimal-pad" placeholder="e.g. 18.5" />
            </Animated.View>
          )}

          {(mode === "arrive" || (mode === "edit" && trip?.endKm !== null)) && (
            <Animated.View entering={FadeInDown.delay(200).duration(300)}>
              <OdometerField label={trip?.method === "photo" ? "Photograph the odometer now you're there" : "Odometer now you're there"} value={end} onChange={setEnd} above={startN || undefined} onPhoto={setEndPhoto} withLocation={mode === "arrive" && trip?.method === "photo"} onPlace={setEndAt} />
            </Animated.View>
          )}

          {(mode === "arrive" || mode === "edit") && distance !== null && (
            <Animated.View key={distance} entering={FadeIn.duration(200)} style={{ flexDirection: "row", alignItems: "baseline", gap: 10, backgroundColor: color.forest950, padding: 14, borderRadius: 16 }}>
              <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.onDark3 }}>DISTANCE</Text>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 28, color: distance > 500 ? color.sand400 : color.paper }}>{km(distance)} km</Text>
              {distance > 500 && <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 12, color: color.sand400 }}>That&apos;s a long way: check both readings.</Text>}
            </Animated.View>
          )}

          {mode === "edit" && (
            <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Anything about this trip" maxLength={500} />
          )}

          {error && (
            <Animated.View entering={FadeIn} style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", padding: 10, borderRadius: 12 }}>
              <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{error}</Text>
            </Animated.View>
          )}

          <Button
            label={busy ? "Saving…" : mode === "start" ? (way === "manual" ? (manualKm ? `Log ${manualKm} km` : "Log the kilometres") : "Start the trip") : mode === "arrive" ? (distance !== null ? `Arrived · ${km(distance)} km` : "I've arrived") : "Save changes"}
            icon="Check"
            onPress={submit}
            disabled={busy || (mode === "start" ? (way === "manual" ? !(Number(manualKm) > 0) : !start) : mode === "arrive" ? !end || !trip : !trip)}
          />
          {mode === "edit" && trip && <Button label="Delete this trip" tone="danger" icon="Close" onPress={remove} disabled={busy} />}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Arrived: the distance, stamped */}
      {done !== null && (
        <Animated.View entering={FadeIn.duration(160)} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(10,33,28,0.6)", alignItems: "center", justifyContent: "center" }}>
          <Animated.View entering={ZoomIn.duration(260)} style={{ backgroundColor: color.paper, paddingHorizontal: 28, paddingVertical: 20, alignItems: "center", borderTopWidth: 4, borderTopColor: color.forest700, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
            <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1.4, color: color.ink3 }}>TRIP LOGGED</Text>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 36, color: color.forest700, marginTop: 4 }}>{km(done)} km</Text>
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}
