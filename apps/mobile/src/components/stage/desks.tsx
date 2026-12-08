import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Icon, type IconName } from "@/components/ui";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";
import type { Desk } from "@/lib/ticket-intake";
import { tint } from "./kit";

/*
 * Which desk? Three cards in the desks' colours, each saying what it's for
 * and what usually comes in. Tap one and you're in.
 */

export const DESK_LOOK: Record<Desk, { label: string; hint: string; hue: string; icon: IconName; examples: string[] }> = {
  support: { label: "Support", hint: "A customer called in", hue: "#0d7a57", icon: "Headset", examples: ["Can't log in", "Email", "Printing", "Software"] },
  field: { label: "Field", hint: "Someone needs to go on site", hue: "#b8873a", icon: "HardHat", examples: ["No internet", "Router", "Cellphone", "CCTV"] },
  dev: { label: "Dev", hint: "A bug in our software", hue: "#5b6db5", icon: "Terminal", examples: ["Bug", "Crash", "Wrong data", "Feature"] },
};
const ORDER: Desk[] = ["support", "field", "dev"];

export function DeskPortals({ open, who, onPick, desks = ORDER }: { open: Record<Desk, number>; who: string; onPick: (d: Desk) => void; desks?: Desk[] }) {
  return (
    <View style={{ flex: 1, paddingHorizontal: 16, gap: 12 }}>
      <View style={{ gap: 6, paddingTop: 4, paddingHorizontal: 4 }}>
        <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.6, color: color.onDark3 }}>{`NEW TICKET · ${who.toUpperCase()}`}</Text>
        <Text style={{ fontFamily: font.display, fontSize: 32, lineHeight: 38, color: color.paper }}>
          Which <Text style={{ fontFamily: font.displayItalic, color: "#9fd8c2" }}>desk</Text> is it for?
        </Text>
      </View>
      {ORDER.filter((d) => desks.includes(d)).map((d, i) => (
        <Portal key={d} desk={d} index={i} open={open[d]} onPick={() => onPick(d)} />
      ))}
    </View>
  );
}

function Portal({ desk, index, open, onPick }: { desk: Desk; index: number; open: number; onPick: () => void }) {
  const look = DESK_LOOK[desk];
  return (
    <Animated.View entering={FadeIn.delay(index * 60).duration(260)} style={{ flex: 1, minHeight: 128 }}>
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          onPick();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${look.label}: ${look.hint}. ${open} open.`}
        style={({ pressed }) => ({
          flex: 1,
          borderRadius: 26,
          overflow: "hidden",
          padding: 18,
          flexDirection: "row",
          alignItems: "center",
          gap: 16,
          backgroundColor: look.hue,
          backgroundImage: `radial-gradient(circle at 18% 30%, ${tint("#ffffff", 0.22)} 0%, ${tint("#ffffff", 0)} 55%), linear-gradient(150deg, ${tint(look.hue, 1)} 0%, ${tint("#06140f", 0.5)} 140%)`,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.28)",
          boxShadow: `0px 18px 34px -24px ${look.hue}, inset 0px 1px 0px 0px rgba(255,255,255,0.35)`,
          opacity: pressed ? 0.88 : 1,
        })}
      >
        <View style={{ width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 1, borderColor: "rgba(255,255,255,0.32)" }}>
          <Icon name={look.icon} size={28} color={color.paper} strokeWidth={1.8} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 10 }}>
            <Text style={{ fontFamily: font.display, fontSize: 28, lineHeight: 33, color: color.paper }}>{look.label}</Text>
            <Text style={{ fontFamily: font.mono, fontSize: 11, color: "rgba(255,253,249,0.82)" }}>{`${open} open`}</Text>
          </View>
          <Text style={{ fontFamily: font.uiMedium, fontSize: 14, lineHeight: 19, color: "rgba(255,253,249,0.92)" }}>{look.hint}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 2 }}>
            {look.examples.map((x) => (
              <View key={x} style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" }}>
                <Text style={{ fontFamily: font.uiMedium, fontSize: 11.5, color: color.paper }}>{x}</Text>
              </View>
            ))}
          </View>
        </View>
        <Icon name="ArrowRight" size={20} color="rgba(255,253,249,0.85)" />
      </Pressable>
    </Animated.View>
  );
}
