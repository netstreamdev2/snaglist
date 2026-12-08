import * as Haptics from "@/lib/haptics";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInDown, LinearTransition, useReducedMotion } from "react-native-reanimated";
import { answerRequest, endAccess, type Grant, type Request } from "@/lib/data";
import { color, font } from "@/lib/theme";
import { Button, Card, Icon, T } from "./ui";
import { frostedPaper } from "@/components/glass";

/* Support access for admins (answer a request, watch or end live access), and the counting stat tile. */

const HOURS = [1, 8, 24, 72, 168] as const;
const short = (h: number) => (h < 24 ? `${h}h` : `${h / 24}d`);
const long = (h: number) => (h < 24 ? `${h} hour${h === 1 ? "" : "s"}` : `${h / 24} day${h === 24 ? "" : "s"}`);

/** A number that counts up to its value (shows it at once with reduced motion). */
export function CountUp({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const start = Date.now();
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / 700);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t === 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [value, reduced]);
  return <Text style={{ fontFamily: font.uiSemibold, fontSize: 30, letterSpacing: -0.8, color: color.ink }}>{reduced ? value : shown}</Text>;
}

export function Stat({ label, value, swatch, index }: { label: string; value: number; swatch: string; index: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(200 + index * 70).duration(420)} style={{ flex: 1 }}>
      <Card style={{ padding: 12, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: swatch }} />
          <T v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flex: 1 }}>
            {label}
          </T>
        </View>
        <CountUp value={value} />
      </Card>
    </Animated.View>
  );
}

function useClock(iso: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  const s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${s >= 86400 ? `${Math.floor(s / 86400)}d ` : ""}${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Support access, for admins: answer a request, or watch and end live access. */
export function SupportCard({ orgId, me, live, request, onChange }: { orgId: string; me: string; live: Grant | null; request: Request | null; onChange: () => void }) {
  const [hours, setHours] = useState<number>(request?.hours ?? 24);
  const [chat, setChat] = useState(request?.includeChat ?? false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const clock = useClock(live?.expiresIso);

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    setMsg(null);
    const err = await fn();
    setBusy(false);
    if (err) setMsg(err);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    onChange();
  }

  if (live) {
    return (
      <Animated.View entering={FadeInDown.duration(400)} style={{ backgroundColor: color.forest900, borderRadius: 20, overflow: "hidden" }}>
        <View style={{ padding: 16, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 36, height: 36, backgroundColor: color.sand400, alignItems: "center", justifyContent: "center", borderRadius: 12 }}>
              <Icon name="Shield" size={20} color={color.forest950} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.sand400, textTransform: "uppercase" }}>Support can see your workspace</Text>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 24, color: color.paper, marginTop: 2 }}>{clock ?? "--:--:--"}</Text>
            </View>
          </View>
          <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.onDark2 }}>
            Opened by {live.grantedBy} · {live.includeChat ? "chat included" : "no chat"} · “{live.reason}”
          </Text>
          <Button label="End access now" icon="Close" tone="danger" disabled={busy} onPress={() => run(() => endAccess(orgId, me))} />
        </View>
      </Animated.View>
    );
  }

  if (request) {
    return (
      <Animated.View entering={FadeInDown.duration(400)} style={{ backgroundColor: color.amberBg, borderWidth: 1, borderColor: color.amberEdge, borderRadius: 16, overflow: "hidden" }}>
        <View style={{ height: 3, backgroundColor: color.amberLine, borderRadius: 1.5 }} />
        <View style={{ padding: 16, gap: 10 }}>
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: "#8a6a1c", textTransform: "uppercase" }}>Support is asking</Text>
          <T v="title" style={{ fontSize: 20, lineHeight: 25 }}>
            {request.requesterName} asks to look inside for {long(request.hours)}
          </T>
          <Text style={{ fontFamily: font.ui, fontSize: 14, fontStyle: "italic", color: color.ink2, borderLeftWidth: 2, borderLeftColor: color.amberLine, paddingLeft: 10 }}>“{request.reason}”</Text>
          <T v="label">How long · up to what they asked</T>
          <View style={{ flexDirection: "row", borderWidth: 1, borderColor: color.sand300, borderRadius: 16, overflow: "hidden" }}>
            {HOURS.map((h, i) => {
              const allowed = h <= request.hours;
              const on = hours === h;
              return (
                <Pressable
                  key={h}
                  disabled={!allowed}
                  onPress={() => setHours(h)}
                  style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: on ? color.forest800 : color.paper, borderLeftWidth: i ? 1 : 0, borderLeftColor: color.sand300, borderRadius: 12 }}
                >
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 13, color: on ? color.paper : allowed ? color.ink : "#b9bfbc" }}>{short(h)}</Text>
                </Pressable>
              );
            })}
          </View>
          {request.includeChat ? (
            <Pressable onPress={() => setChat(!chat)} style={{ flexDirection: "row", alignItems: "center", gap: 10, ...frostedPaper, borderWidth: 1, padding: 12, borderRadius: 12 }}>
              <Icon name="Chat" size={19} color={chat ? color.forest700 : color.ink3} />
              <Text style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 14, color: color.ink }}>{chat ? "Chat included" : "Chat left out"}</Text>
              <View style={{ width: 44, height: 26, borderWidth: 1, borderColor: chat ? color.forest700 : color.sand400, backgroundColor: chat ? color.forest700 : color.sand200, justifyContent: "center", paddingHorizontal: 2, borderRadius: 8 }}>
                <Animated.View layout={LinearTransition.springify()} style={{ width: 20, height: 20, backgroundColor: color.paper, alignSelf: chat ? "flex-end" : "flex-start", borderRadius: 6 }} />
              </View>
            </Pressable>
          ) : (
            <T v="small">They didn&apos;t ask for chat, so it stays closed.</T>
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} label={`Approve ${short(hours)}`} icon="Check" disabled={busy} onPress={() => run(() => answerRequest(request.id, true, hours, chat))} />
            <Button label="Decline" tone="ghost" disabled={busy} onPress={() => run(() => answerRequest(request.id, false))} />
          </View>
          {msg && <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{msg}</Text>}
        </View>
      </Animated.View>
    );
  }

  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}>
      <View style={{ width: 36, height: 36, backgroundColor: color.forest50, alignItems: "center", justifyContent: "center", borderRadius: 12 }}>
        <Icon name="Lock" size={18} color={color.forest700} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="strong">Support access is locked</T>
        <T v="small">Snaglist support can&apos;t see inside. You&apos;ll get a notification if they ask.</T>
      </View>
    </Card>
  );
}

