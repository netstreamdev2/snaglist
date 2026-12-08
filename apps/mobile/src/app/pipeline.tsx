import { goBack } from "@/lib/nav";
import * as Haptics from "@/lib/haptics";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClientMark } from "@/components/client-picker";
import { Card, Icon, ScreenHeader, T } from "@/components/ui";
import { chanceOf, DEAL_STAGE, loadDeals, moveDeal, OPEN_STAGES, rand, yearValue, type Deal, type DealStage } from "@/lib/deals";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { glassBackdrop } from "@/components/glass";

/*
 * The pipeline on the phone, for admins: every open deal by stage, with
 * the totals; tap a deal to move it on, back, win it or lose it (with a
 * reason). Adding and editing deals is on the console.
 */

let seq = 0;

export default function PipelineScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [losing, setLosing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId) return;
    let live = true;
    const reload = () => void loadDeals(orgId).then((d) => live && setDeals(d));
    reload();
    const ch = supabase.channel(`deals:${orgId}:${++seq}`).on("postgres_changes", { event: "*", schema: "public", table: "deals", filter: `org_id=eq.${orgId}` }, reload).subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [orgId]);

  if (viewer?.role !== "admin") {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader title="Pipeline" onBack={() => goBack()} />
        <T style={{ padding: 16 }}>The pipeline is for admins: deal values are commercial, like contract values.</T>
      </View>
    );
  }

  const move = async (d: Deal, to: DealStage, why?: string) => {
    setError(null);
    const err = await moveDeal(d.id, to, why);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    setDeals((list) => list?.map((x) => (x.id === d.id ? { ...x, stage: to, lostReason: why ?? null } : x)) ?? null);
    setOpenId(null);
    setLosing(null);
    setReason("");
  };

  const open = (deals ?? []).filter((d) => OPEN_STAGES.includes(d.stage));
  const total = open.reduce((n, d) => n + yearValue(d), 0);
  const forecast = open.reduce((n, d) => n + (yearValue(d) * chanceOf(d)) / 100, 0);

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Admins" title="Pipeline" onBack={() => goBack()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 + insets.bottom }}>
        <Card style={{ flexDirection: "row" }}>
          {[
            ["Open", rand(total, true), `${open.length} deals`],
            ["Forecast", rand(forecast, true), "× each chance"],
          ].map(([k, v, note], i) => (
            <View key={k} style={{ flex: 1, padding: 12, borderLeftWidth: i ? 1 : 0, borderLeftColor: color.sand300 }}>
              <T v="label">{k}</T>
              <Text style={{ fontFamily: font.monoMedium, fontSize: 20, color: i ? color.forest700 : color.ink, marginTop: 4 }}>{v}</Text>
              <T v="small">{note}</T>
            </View>
          ))}
        </Card>
        {error && <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{error}</Text>}
        {deals === null && <T v="small">Loading…</T>}

        {[...OPEN_STAGES, "won" as DealStage, "lost" as DealStage].map((stage) => {
          const items = (deals ?? []).filter((d) => d.stage === stage).slice(0, stage === "won" || stage === "lost" ? 5 : 50);
          if (!items.length && (stage === "won" || stage === "lost")) return null;
          const sum = items.reduce((n, d) => n + yearValue(d), 0);
          return (
            <View key={stage} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ width: 10, height: 10, backgroundColor: DEAL_STAGE[stage].tone, borderRadius: 3 }} />
                <Text style={{ flex: 1, fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: color.ink2 }}>
                  {DEAL_STAGE[stage].label} · {items.length}
                </Text>
                <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>{rand(sum, true)}</Text>
              </View>
              {!items.length && <T v="small">Nothing here.</T>}
              {items.map((d, i) => {
                const at = OPEN_STAGES.indexOf(d.stage);
                const expanded = openId === d.id;
                return (
                  <Animated.View key={d.id} entering={FadeInDown.delay(Math.min(i, 6) * 30).duration(240)} layout={LinearTransition}>
                    <Card style={{ borderLeftWidth: 4, borderLeftColor: DEAL_STAGE[d.stage].tone }}>
                      <Pressable onPress={() => setOpenId(expanded ? null : d.id)} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12 }}>
                        <ClientMark id={d.clientId} name={d.clientName} size={32} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>
                            {d.title}
                          </Text>
                          <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                            {d.clientName}
                            {d.expectedClose && at >= 0 ? ` · closes ${d.expectedClose}` : ""}
                            {d.stage === "lost" && d.lostReason ? ` · ${d.lostReason}` : ""}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={{ fontFamily: font.monoMedium, fontSize: 13, color: color.ink }}>{rand(d.valueCents, true)}</Text>
                          <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3 }}>{d.billing === "monthly" ? "/mo" : d.billing === "annual" ? "/yr" : "once"} · {chanceOf(d)}%</Text>
                        </View>
                      </Pressable>
                      {expanded && at >= 0 && (
                        <Animated.View entering={FadeInDown.duration(200)} style={{ borderTopWidth: 1, borderTopColor: color.sand300, padding: 10, gap: 8 }}>
                          {losing === d.id ? (
                            <>
                              <T v="label">Why was it lost?</T>
                              <TextInput autoFocus value={reason} onChangeText={setReason} maxLength={500} placeholder="Price, a competitor, timing…" placeholderTextColor="#9aa39f" style={{ minHeight: 46, borderWidth: 1, borderColor: color.breach, backgroundColor: color.paper, paddingHorizontal: 12, fontFamily: font.ui, fontSize: 15, color: color.ink, borderRadius: 12 }} />
                              <Pressable disabled={!reason.trim()} onPress={() => void move(d, "lost", reason)} style={{ height: 44, alignItems: "center", justifyContent: "center", backgroundColor: color.breach, opacity: reason.trim() ? 1 : 0.5, borderRadius: 12 }}>
                                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.paper }}>Mark as lost</Text>
                              </Pressable>
                            </>
                          ) : (
                            <View style={{ flexDirection: "row", gap: 6 }}>
                              <Pressable disabled={at === 0} onPress={() => void move(d, OPEN_STAGES[at - 1]!)} style={{ flex: 1, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.sand300, opacity: at === 0 ? 0.4 : 1, borderRadius: 12 }}>
                                <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.ink2 }}>Back</Text>
                              </Pressable>
                              <Pressable onPress={() => setLosing(d.id)} style={{ flex: 1, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.breach, borderRadius: 12 }}>
                                <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>Lost</Text>
                              </Pressable>
                              <Pressable onPress={() => void move(d, at === OPEN_STAGES.length - 1 ? "won" : OPEN_STAGES[at + 1]!)} style={{ flex: 1.4, height: 42, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 12 }}>
                                <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.paper }}>{at === OPEN_STAGES.length - 1 ? "Won" : DEAL_STAGE[OPEN_STAGES[at + 1]!].label}</Text>
                                <Icon name={at === OPEN_STAGES.length - 1 ? "Check" : "ArrowRight"} size={15} color={color.paper} />
                              </Pressable>
                            </View>
                          )}
                        </Animated.View>
                      )}
                    </Card>
                  </Animated.View>
                );
              })}
            </View>
          );
        })}
        <T v="small">Add and edit deals on the console: Records → Pipeline.</T>
      </ScrollView>
    </View>
  );
}
