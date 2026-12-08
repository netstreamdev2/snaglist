import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import Svg, { Line, Path } from "react-native-svg";
import type { Person } from "@/lib/data";
import { loadSignoffs, PAD, type Signoff } from "@/lib/signoff";
import { color, font } from "@/lib/theme";
import { Icon } from "./ui";
import { frostedPaper } from "@/components/glass";

/** The client's sign-off on a closed job: their signature, name, when, the rating and comment; or why nobody signed. */
export function SignoffCard({ ticketId, refreshKey, people, closed, canCollect }: { ticketId: string; refreshKey: string; people: Map<string, Person>; closed: boolean; canCollect: boolean }) {
  const [list, setList] = useState<Signoff[]>([]);
  useEffect(() => {
    let live = true;
    void loadSignoffs(ticketId).then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, [ticketId, refreshKey]);
  const s = list[0];
  if (!s) {
    // A closed job nobody signed for yet: the technician can still hand the phone over.
    if (!closed || !canCollect) return null;
    return (
      <Pressable onPress={() => router.push({ pathname: "/sign-off", params: { id: ticketId } })} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderWidth: 1, borderStyle: "dashed", borderColor: color.forest700, backgroundColor: pressed ? color.sand100 : color.paper, borderRadius: 16 })}>
        <Icon name="Signature" size={20} color={color.forest700} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>Get the client&apos;s signature</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>Closed without a sign-off. Hand them the phone.</Text>
        </View>
        <Icon name="ArrowRight" size={18} color={color.forest700} />
      </Pressable>
    );
  }
  const when = new Date(s.at).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const by = s.collectedBy ? people.get(s.collectedBy)?.name : null;

  return (
    <Animated.View entering={FadeInDown.duration(300)} style={{ borderWidth: 1, ...frostedPaper, borderRadius: 16, overflow: "hidden" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.sand200 }}>
        <Icon name="Signature" size={18} color={s.signature ? color.forest700 : color.ink3} />
        <Text style={{ flex: 1, fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.ink3 }}>{s.signature ? "CLIENT SIGN-OFF" : "NO CLIENT SIGNATURE"}</Text>
        <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3 }}>{when}</Text>
      </View>
      <View style={{ padding: 14, gap: 10 }}>
        {s.signature ? (
          <>
            <View style={{ width: "100%", aspectRatio: PAD.w / PAD.h, backgroundColor: "#fffdf8", borderWidth: 1, borderColor: color.sand200, borderRadius: 16 }}>
              <Svg width="100%" height="100%" viewBox={`0 0 ${PAD.w} ${PAD.h}`}>
                <Line x1={40} y1={170} x2={PAD.w - 40} y2={170} stroke={color.sand300} strokeWidth={1.5} />
                <Path d={s.signature} stroke={color.ink} strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </View>
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>
              {s.name}
              {by ? <Text style={{ fontFamily: font.ui, color: color.ink3 }}> · collected by {by}</Text> : null}
            </Text>
          </>
        ) : (
          <Text style={{ fontFamily: font.ui, fontSize: 14.5, color: color.ink2 }}>
            {s.noSignature}
            {by ? <Text style={{ color: color.ink3 }}> · {by}</Text> : null}
          </Text>
        )}
        {s.rating ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <View key={n} style={{ width: 14, height: 14, backgroundColor: n <= s.rating! ? color.forest700 : "transparent", borderWidth: 1.5, borderColor: n <= s.rating! ? color.forest700 : color.sand400, borderRadius: 4 }} />
            ))}
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700, marginLeft: 6 }}>{s.rating}/5</Text>
          </View>
        ) : null}
        {s.comment ? <Text style={{ fontFamily: font.ui, fontSize: 14, fontStyle: "italic", color: color.ink2 }}>“{s.comment}”</Text> : null}
      </View>
    </Animated.View>
  );
}
