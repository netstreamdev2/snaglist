import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import type { HomeAlert } from "@/lib/data";
import { KITS, type Kit } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import { code } from "@/lib/tickets";
import { Icon, type IconName } from "./ui";

export const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
};

function look(kind: string): { kit: Kit; icon: IconName } {
  if (kind === "assigned") return { kit: KITS[3]!, icon: "Badge" };
  if (kind === "created") return { kit: KITS[0]!, icon: "Plus" };
  if (kind === "priority") return { kit: KITS[1]!, icon: "Alert" };
  if (kind.startsWith("sla_")) return { kit: KITS[5]!, icon: "Timer" };
  if (kind === "update" || kind === "customer_message") return { kit: KITS[8]!, icon: "Chat" };
  if (kind === "attachment") return { kit: KITS[7]!, icon: "Camera" };
  return { kit: KITS[4]!, icon: "Check" };
}

/** One alert: a kit block, who did what, the ticket, how long ago, and a dot while unread. */
export function AlertRow({ a, now, index, unread }: { a: HomeAlert; now: number; index: number; unread?: boolean }) {
  const { kit, icon } = look(a.kind);
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 45).duration(320)} layout={LinearTransition}>
      <Pressable onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: a.ticketId } })} style={({ pressed }) => [{ flexDirection: "row", backgroundColor: unread ? color.paper : color.sand50, borderWidth: 1, borderColor: color.sand300, borderRadius: 16, overflow: "hidden" }, pressed && { backgroundColor: color.sand100 }]}>
        <View style={{ width: 44, backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={18} color={kit.fg} />
        </View>
        <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 10, gap: 2 }}>
          <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 19, color: color.ink2 }}>
            <Text style={{ fontFamily: font.uiSemibold, color: color.ink }}>{a.who}</Text> {a.text}
          </Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.ink3 }}>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: color.ink }}>{code(a.number)}</Text> · {a.title}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end", paddingTop: 10, paddingRight: 10, gap: 6 }}>
          <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3 }}>{ago(a.at, now)}</Text>
          {unread && <View style={{ width: 7, height: 7, backgroundColor: color.forest700, borderRadius: 2 }} />}
        </View>
      </Pressable>
    </Animated.View>
  );
}
