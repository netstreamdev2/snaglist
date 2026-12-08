import { goBack } from "@/lib/nav";
import Mapbox, { Camera, LineLayer, MapView, MarkerView, ShapeSource } from "@rnmapbox/maps";
import * as Haptics from "@/lib/haptics";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PURPOSES, PurposeGrid } from "@/components/trip-pickers";
import { Button, Icon, ScreenHeader, T } from "@/components/ui";
import { hasMapbox, MAPBOX_TOKEN, newSession, retrieve, route, suggest, type Route, type Suggestion } from "@/lib/mapbox";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { here, km, logWholeTrip, type Place } from "@/lib/trips";
import { glassBackdrop } from "@/components/glass";

if (hasMapbox) void Mapbox.setAccessToken(MAPBOX_TOKEN);

type End = "from" | "to";

/** Our own sharp pin: a square with a code letter, never a stock marker. */
function Pin({ label, dark }: { label: string; dark?: boolean }) {
  return (
    <View style={{ alignItems: "center" }}>
      <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", backgroundColor: dark ? color.forest900 : color.sand400, borderWidth: 2, borderColor: color.paper, borderRadius: 9 }}>
        <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: dark ? color.paper : color.forest950 }}>{label}</Text>
      </View>
      <View style={{ width: 2, height: 10, backgroundColor: dark ? color.forest900 : color.sand400, borderRadius: 1 }} />
    </View>
  );
}

/**
 * Log a trip from a road route: start where you are (or search a start),
 * search or tap the destination, and the road distance is the kilometres.
 * Location is read once, when the screen opens, and only with permission.
 */
export default function TripRoute() {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;

  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [editing, setEditing] = useState<End | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Suggestion[]>([]);
  const session = useRef(newSession());
  const [found, setFound] = useState<Route | null>(null);
  const [routing, setRouting] = useState(false);
  const [drawn, setDrawn] = useState(0);
  const [purpose, setPurpose] = useState(PURPOSES[0]!);
  const [client, setClient] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [locating, setLocating] = useState(true);

  // Where you are, once.
  useEffect(() => {
    if (!hasMapbox) return;
    here().then((p) => {
      setLocating(false);
      if (p) setFrom({ ...p, name: p.name ?? "Where you are" });
    });
  }, []);

  // Search as you type (debounced).
  useEffect(() => {
    if (!editing) return;
    const t = setTimeout(() => {
      suggest(q, session.current, from ?? to).then(setHits);
    }, 260);
    return () => clearTimeout(t);
  }, [q, editing, from, to]);

  // Road route whenever both ends are set.
  useEffect(() => {
    if (!from || !to) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the spinner while Mapbox answers
    setRouting(true);
    route(from, to).then((r) => {
      if (!live) return;
      setRouting(false);
      setFound(r);
      setDrawn(0);
      if (!r) setError("No road route between those places.");
      else setError("");
    });
    return () => {
      live = false;
    };
  }, [from, to]);

  // The line draws itself along the road, start to end.
  useEffect(() => {
    if (!found) return;
    const total = found.line.length;
    if (reduced) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reduced motion shows the final frame
      setDrawn(total);
      return;
    }
    const began = Date.now();
    const dur = 1100;
    let frame = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - began) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setDrawn(Math.max(2, Math.round(total * eased)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [found, reduced]);

  const shape = useMemo(() => {
    if (!found || drawn < 2) return null;
    return { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: found.line.slice(0, drawn) } };
  }, [found, drawn]);

  const bounds = useMemo((): { center: [number, number] } | { ne: [number, number]; sw: [number, number] } | null => {
    const pts = found?.line ?? [from, to].filter((p): p is Place => Boolean(p)).map((p) => [p.lng, p.lat] as [number, number]);
    if (pts.length === 0) return null;
    if (pts.length === 1) return { center: pts[0]! };
    const lngs = pts.map((p) => p[0]);
    const lats = pts.map((p) => p[1]);
    const ne: [number, number] = [Math.max(...lngs), Math.max(...lats)];
    const sw: [number, number] = [Math.min(...lngs), Math.min(...lats)];
    return { ne, sw };
  }, [found, from, to]);

  const pick = async (s: Suggestion) => {
    const p = await retrieve(s.id, session.current);
    session.current = newSession();
    if (!p) return setError("Couldn't find that place. Try another.");
    void Haptics.selectionAsync();
    const named = { ...p, name: p.name ?? s.name };
    if (editing === "from") setFrom(named);
    else setTo(named);
    setEditing(null);
    setQ("");
    setHits([]);
  };

  const tapMap = (e: GeoJSON.Feature) => {
    if (editing === "from") return;
    const g = e.geometry as GeoJSON.Point | undefined;
    if (!g || g.type !== "Point") return;
    const [lng, lat] = g.coordinates as [number, number];
    void Haptics.selectionAsync();
    setTo({ lat, lng, name: `Dropped pin · ${lat.toFixed(4)}, ${lng.toFixed(4)}` });
    setEditing(null);
  };

  const submit = async () => {
    if (!orgId || !found || !from || !to) return;
    setBusy(true);
    setError("");
    const r = await logWholeTrip({ orgId, method: "route", km: found.km, purpose, client, ticketId: null, from, to });
    setBusy(false);
    if ("error" in r) return setError(r.error);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setDone(found.km);
    setTimeout(() => goBack(), 1300);
  };

  if (!hasMapbox) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top }}>
        <ScreenHeader eyebrow="Kilometres" title="Map route" onBack={() => goBack()} />
        <View style={{ padding: 16, gap: 12 }}>
          <T v="title">The map needs a Mapbox key</T>
          <T>Add the public token (it starts with pk.) to apps/mobile/.env.local as EXPO_PUBLIC_MAPBOX_TOKEN, then restart the app. Until then, log the trip by odometer or enter the kilometres.</T>
          <Button label="Back to the other ways" tone="ghost" onPress={() => goBack()} />
        </View>
      </View>
    );
  }

  const field = (end: End, value: Place | null, placeholder: string) => {
    const on = editing === end;
    return (
      <Pressable
        onPress={() => {
          setEditing(end);
          setQ("");
          setHits([]);
        }}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingHorizontal: 10, backgroundColor: color.paper, borderWidth: 1, borderColor: on ? color.forest700 : color.sand300, borderRadius: 12 }}
      >
        <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center", backgroundColor: end === "from" ? color.forest900 : color.sand400, borderRadius: 7 }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 10, color: end === "from" ? color.paper : color.forest950 }}>{end === "from" ? "A" : "B"}</Text>
        </View>
        {on ? (
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder={end === "from" ? "Search a start" : "Search a client, street or town"}
            placeholderTextColor="#9aa39f"
            returnKeyType="search"
            style={{ flex: 1, fontFamily: font.ui, fontSize: 15, color: color.ink, paddingVertical: 8 }}
          />
        ) : (
          <Text style={{ flex: 1, fontFamily: value ? font.uiSemibold : font.ui, fontSize: 14.5, color: value ? color.ink : color.ink3 }}>
            {value?.name ?? placeholder}
          </Text>
        )}
        {on && (
          <Pressable onPress={() => setEditing(null)} hitSlop={10} accessibilityLabel="Close search">
            <Icon name="Close" size={18} color={color.ink3} />
          </Pressable>
        )}
      </Pressable>
    );
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top }}>
      <ScreenHeader eyebrow="Kilometres" title="Map route" onBack={() => goBack()} />

      <View style={{ paddingHorizontal: 16, gap: 6, paddingBottom: 10, zIndex: 5 }}>
        {field("from", from, locating ? "Finding where you are…" : "Where are you starting?")}
        {field("to", to, "Search or tap the map")}
        {editing && hits.length > 0 && (
          <Animated.View entering={FadeIn.duration(160)} style={{ position: "absolute", left: 16, right: 16, top: editing === "from" ? 50 : 102, backgroundColor: color.paper, borderWidth: 1, borderColor: color.sand300, elevation: 8, shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
            {hits.map((h, i) => (
              <Pressable key={h.id} onPress={() => void pick(h)} style={({ pressed }) => [{ paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: color.sand200 }, pressed && { backgroundColor: color.sand50 }]}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>{h.name}</Text>
                {h.detail ? <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>{h.detail}</Text> : null}
              </Pressable>
            ))}
          </Animated.View>
        )}
      </View>

      <View style={{ flex: 1, minHeight: 220, borderTopWidth: 1, borderBottomWidth: 1, borderColor: color.sand300 }}>
        <MapView style={{ flex: 1 }} styleURL={Mapbox.StyleURL.Light} onPress={tapMap} scaleBarEnabled={false} logoPosition={{ bottom: 6, left: 6 }} attributionPosition={{ bottom: 6, right: 6 }}>
          {bounds && "ne" in bounds ? (
            <Camera bounds={{ ne: bounds.ne, sw: bounds.sw, paddingTop: 50, paddingBottom: 50, paddingLeft: 40, paddingRight: 40 }} animationDuration={reduced ? 0 : 900} animationMode="easeTo" />
          ) : (
            <Camera centerCoordinate={bounds?.center ?? [28.0473, -26.2041]} zoomLevel={bounds ? 13 : 9} animationDuration={reduced ? 0 : 700} />
          )}
          {shape && (
            <ShapeSource id="route" shape={shape}>
              <LineLayer id="route-casing" style={{ lineColor: color.paper, lineWidth: 9, lineCap: "square", lineJoin: "miter" }} />
              <LineLayer id="route-line" style={{ lineColor: color.forest700, lineWidth: 5, lineCap: "square", lineJoin: "miter" }} />
            </ShapeSource>
          )}
          {from && (
            <MarkerView coordinate={[from.lng, from.lat]} anchor={{ x: 0.5, y: 1 }}>
              <Pin label="A" dark />
            </MarkerView>
          )}
          {to && (
            <MarkerView coordinate={[to.lng, to.lat]} anchor={{ x: 0.5, y: 1 }}>
              <Pin label="B" />
            </MarkerView>
          )}
        </MapView>
        {routing && (
          <View style={{ position: "absolute", top: 10, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: color.forest950, borderRadius: 12 }}>
            <ActivityIndicator size="small" color={color.sand400} />
            <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.paper }}>Finding the road…</Text>
          </View>
        )}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, maxHeight: 300 }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 16 }}>
        {found ? (
          <Animated.View entering={FadeInDown.duration(280)} style={{ flexDirection: "row", backgroundColor: color.forest900, borderRadius: 20, overflow: "hidden" }}>
            <View style={{ flex: 1, padding: 12 }}>
              <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.sand400, textTransform: "uppercase" }}>By road</Text>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 28, color: color.paper }}>{km(found.km)} km</Text>
            </View>
            <View style={{ width: 110, padding: 12, borderLeftWidth: 1, borderLeftColor: color.forest700, justifyContent: "center" }}>
              <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.sand400, textTransform: "uppercase" }}>Drive</Text>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 18, color: color.paper }}>{found.minutes >= 60 ? `${Math.floor(found.minutes / 60)} h ${found.minutes % 60}` : `${found.minutes} min`}</Text>
            </View>
          </Animated.View>
        ) : (
          <T v="small">{to ? "" : "Search for the destination above, or tap it on the map. The road distance becomes the trip's kilometres."}</T>
        )}

        {found && (
          <>
            <PurposeGrid value={purpose} onChange={setPurpose} />
            <TextInput value={client} onChangeText={setClient} placeholder="Client (optional)" placeholderTextColor="#9aa39f" style={{ minHeight: 46, borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.86)", paddingHorizontal: 12, fontFamily: font.ui, fontSize: 15, color: color.ink, borderRadius: 12 }} />
          </>
        )}

        {error ? <T style={{ color: color.breach }}>{error}</T> : null}

        {done !== null ? (
          <Animated.View entering={ZoomIn.duration(240)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, backgroundColor: color.forest700, borderRadius: 16 }}>
            <Icon name="Check" size={20} color={color.paper} />
            <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>{km(done)} km logged</Text>
          </Animated.View>
        ) : (
          <Button label={busy ? "Saving…" : found ? `Log ${km(found.km)} km` : "Pick a destination"} icon="Navigate" disabled={busy || !found || !orgId} onPress={() => void submit()} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
