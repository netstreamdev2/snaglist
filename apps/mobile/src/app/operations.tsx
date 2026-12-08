import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { frostedPaper, glassBackdrop, glassInset } from "@/components/glass";
import { useNow } from "@/components/tickets";
import { Icon, ScreenHeader, T } from "@/components/ui";
import { loadTickets } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { goBack } from "@/lib/nav";
import { drivesForWork } from "@/lib/trips";
import { amount, DELIVERY_STATUS, expectedWords, loadOps, lowStock, moveDelivery, moveStock, type Delivery, type OpsData, type StockItem } from "@/lib/ops";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import type { Ticket } from "@/lib/tickets";
import { color, font } from "@/lib/theme";
import { useModules } from "@/lib/workspace-modules";

/*
 * Operations on the phone (2026-12-08): deliveries and stock, the console's
 * Operations area in a pocket. Operations and Admins mark deliveries on
 * their way or delivered (with who received it) and record stock that came
 * in; everyone records stock used on a job, on one of their tickets. Adding
 * suppliers, items and deliveries is on the console. Live over Realtime.
 * Calm: fades only, a soft glow where a number changes. Names wrap.
 * Who it's for (2026-12-08): Operations, Admins and field technicians; a
 * developer or anyone else is turned away (the row under Me is hidden too).
 */

type Tab = "deliveries" | "stock";
const CLOSED = new Set(["done", "closed", "released"]);
const GREEN = "#1f7a4d";
const AMBER = "#b45309";

export default function OperationsScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const now = useNow(60_000);
  const orgId = viewer?.workspace?.id;
  const modules = useModules(orgId);
  const canRun = viewer?.role === "admin" || viewer?.role === "operations";
  const [tab, setTab] = useState<Tab>(canRun ? "deliveries" : "stock");
  const [data, setData] = useState<OpsData | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    const [d, t] = await Promise.all([loadOps(supabase, orgId), loadTickets(orgId)]);
    setData(d);
    setTickets(t);
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    void Promise.all([loadOps(supabase, orgId), loadTickets(orgId)]).then(([d, t]) => {
      if (!alive) return;
      setData(d);
      setTickets(t);
    });
    return () => {
      alive = false;
    };
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    const ch = supabase.channel(topic(`ops:${orgId}`));
    for (const table of ["suppliers", "deliveries", "stock_items"]) ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `org_id=eq.${orgId}` }, () => void load());
    ch.subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [orgId, load]);

  if (viewer && !canRun && !drivesForWork(viewer)) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader eyebrow="Operations" title="Not part of your job" onBack={() => goBack()} />
        <T style={{ padding: 16 }}>Deliveries and stock are for Operations, admins and field technicians.</T>
      </View>
    );
  }

  if (!modules.operations) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader eyebrow="Operations" title="Switched off" onBack={() => goBack()} />
        <T style={{ padding: 16 }}>Your workspace has Operations switched off. An admin can switch it on in Settings → Features on the console.</T>
      </View>
    );
  }

  const myOpen = tickets.filter((t) => !CLOSED.has(t.status) && (t.assignees.includes(viewer?.id ?? "") || t.createdBy === viewer?.id));
  const open = (data?.deliveries ?? []).filter((d) => d.status === "ordered" || d.status === "on_the_way");
  const late = open.filter((d) => expectedWords(d.expectedOn, now)?.late);
  const low = (data?.stock ?? []).filter(lowStock);

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Operations" title={tab === "deliveries" ? "Deliveries" : "Stock"} onBack={() => goBack()} />
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 22, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: "rgba(16,36,31,0.1)" }}>
        {(["deliveries", "stock"] as Tab[]).map((k) => {
          const on = tab === k;
          const badge = k === "deliveries" ? (late.length ? `${late.length} late` : open.length ? String(open.length) : "") : low.length ? `${low.length} low` : "";
          return (
            <Pressable key={k} onPress={() => (setTab(k), void Haptics.selectionAsync())} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ paddingTop: 6, paddingBottom: 10, flexDirection: "row", gap: 6, alignItems: "center", borderBottomWidth: 2, borderBottomColor: on ? color.forest700 : "transparent", marginBottom: -1 }}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: on ? color.forest800 : color.ink3 }}>{k === "deliveries" ? "Deliveries" : "Stock"}</Text>
              {badge ? <Text style={{ fontFamily: font.mono, fontSize: 11, color: badge.includes("late") ? color.breach : badge.includes("low") ? AMBER : color.ink3 }}>{badge}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {data === null ? (
          <View style={[frostedPaper, { height: 90, borderRadius: 20 }]} />
        ) : tab === "deliveries" ? (
          <Deliveries data={data} now={now} canRun={canRun} onMoved={load} />
        ) : (
          <Stock orgId={orgId!} data={data} canRun={canRun} myTickets={myOpen} onMoved={load} />
        )}
      </ScrollView>
    </View>
  );
}

function Empty({ icon, title, body }: { icon: "Box" | "Van"; title: string; body: string }) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[frostedPaper, { borderRadius: 20, padding: 18, alignItems: "center", gap: 6 }]}>
      <Icon name={icon} size={24} color={color.forest700} />
      <Text style={{ fontFamily: font.display, fontSize: 19, color: color.ink }}>{title}</Text>
      <T v="small" style={{ textAlign: "center" }}>
        {body}
      </T>
    </Animated.View>
  );
}

function Tag({ hue, text }: { hue: string; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, minHeight: 24, borderRadius: 7, backgroundColor: `${hue}1c`, borderWidth: 1, borderColor: `${hue}38` }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: hue }} />
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: hue }}>{text}</Text>
    </View>
  );
}

function Soft({ label, onPress, tone = color.forest700, disabled }: { label: string; onPress: () => void; tone?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [glassInset, { minHeight: 42, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: tone }}>{label}</Text>
    </Pressable>
  );
}

function Go({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => ({ flexGrow: 1, minHeight: 46, paddingHorizontal: 16, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #4e7d70 0%, #1a4f43 60%)", opacity: disabled ? 0.5 : pressed ? 0.88 : 1 })}>
      <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>{label}</Text>
    </Pressable>
  );
}

const inputStyle = [glassInset, { minHeight: 46, borderRadius: 12, paddingHorizontal: 12, fontFamily: font.ui, fontSize: 15, color: color.ink }];

/* ---------- Deliveries ---------- */

function Deliveries({ data, now, canRun, onMoved }: { data: OpsData; now: number; canRun: boolean; onMoved: () => Promise<void> }) {
  const [showDone, setShowDone] = useState(false);
  const suppliers = new Map(data.suppliers.map((s) => [s.id, s.name]));
  const stock = new Map(data.stock.map((s) => [s.id, s]));
  const isOpen = (d: Delivery) => d.status === "ordered" || d.status === "on_the_way";
  const list = data.deliveries
    .filter((d) => (showDone ? d.status === "delivered" : isOpen(d)))
    .sort((a, b) => (showDone ? (b.deliveredAtMs ?? 0) - (a.deliveredAtMs ?? 0) : (a.expectedOn ?? "9999").localeCompare(b.expectedOn ?? "9999")));

  return (
    <>
      <Pressable onPress={() => setShowDone((v) => !v)} accessibilityRole="button" hitSlop={6} style={{ alignSelf: "flex-start" }}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.forest700 }}>{showDone ? "← Still to come" : "Show what's been delivered"}</Text>
      </Pressable>
      {list.length === 0 ? (
        <Empty icon="Van" title={showDone ? "Nothing delivered lately." : "Nothing on order."} body={showDone ? "Deliveries show here once they arrive." : "Deliveries are logged on the console when something is ordered; they wait here until they arrive."} />
      ) : (
        list.map((d, i) => <DeliveryCard key={d.id} d={d} index={i} now={now} canRun={canRun} supplier={d.supplierId ? suppliers.get(d.supplierId) : undefined} item={d.stockItemId ? stock.get(d.stockItemId) : undefined} onMoved={onMoved} />)
      )}
    </>
  );
}

function DeliveryCard({ d, index, now, canRun, supplier, item, onMoved }: { d: Delivery; index: number; now: number; canRun: boolean; supplier?: string; item?: StockItem; onMoved: () => Promise<void> }) {
  const [receiving, setReceiving] = useState(false);
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const st = DELIVERY_STATUS[d.status];
  const expected = d.status === "ordered" || d.status === "on_the_way" ? expectedWords(d.expectedOn, now) : null;

  const move = async (status: Delivery["status"], receivedBy?: string) => {
    setBusy(true);
    setError(null);
    const err = await moveDelivery(supabase, d.id, status, receivedBy);
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    setReceiving(false);
    await onMoved();
  };

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 35).duration(240)} style={[frostedPaper, { borderRadius: 20, padding: 14, paddingLeft: 18, gap: 8, overflow: "hidden" }]}>
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: st.hue }} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Tag hue={st.hue} text={st.label} />
        {expected && <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: expected.late ? color.breach : color.ink3 }}>{expected.text}</Text>}
      </View>
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 16, lineHeight: 22, color: color.ink }}>{d.what}</Text>
      <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>
        {[supplier ? `From ${supplier}` : null, d.reference ? `Ref ${d.reference}` : null, item && d.quantity !== null ? `${amount(d.quantity, item.unit)} × ${item.name} for stock` : null].filter(Boolean).join(" · ") || "No supplier given"}
      </Text>
      {d.status === "delivered" && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="Check" size={15} color={GREEN} />
          <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 13, color: GREEN }}>Received by {d.receivedBy}</Text>
        </View>
      )}
      {canRun && (d.status === "ordered" || d.status === "on_the_way") && !receiving && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {d.status === "ordered" && <Soft label="It's on its way" onPress={() => void move("on_the_way")} disabled={busy} />}
          <Soft label="Delivered" onPress={() => setReceiving(true)} disabled={busy} />
        </View>
      )}
      {receiving && (
        <Animated.View entering={FadeIn.duration(180)} style={{ gap: 8 }}>
          <TextInput autoFocus value={who} onChangeText={(v) => setWho(v.slice(0, 120))} placeholder="Who received it?" placeholderTextColor={color.ink3} accessibilityLabel="Who received it" style={inputStyle} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Go label={busy ? "Saving…" : item && d.quantity !== null ? `Received · +${amount(d.quantity, item.unit)} stock` : "Received"} onPress={() => void move("delivered", who)} disabled={busy || !who.trim()} />
            <Soft label="Not yet" tone={color.ink3} onPress={() => setReceiving(false)} />
          </View>
        </Animated.View>
      )}
      {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
    </Animated.View>
  );
}

/* ---------- Stock ---------- */

function Stock({ orgId, data, canRun, myTickets, onMoved }: { orgId: string; data: OpsData; canRun: boolean; myTickets: Ticket[]; onMoved: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const list = data.stock.filter((i) => !words || `${i.name} ${i.sku ?? ""} ${i.location ?? ""}`.toLowerCase().includes(words)).sort((a, b) => Number(lowStock(b)) - Number(lowStock(a)) || a.name.localeCompare(b.name));
  return (
    <>
      <View style={[glassInset, { flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 14 }]}>
        <Icon name="Search" size={16} color={color.ink3} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search stock" placeholderTextColor={color.ink3} accessibilityLabel="Search stock" style={{ flex: 1, fontFamily: font.ui, fontSize: 15, color: color.ink, paddingVertical: 0 }} />
      </View>
      {list.length === 0 ? (
        <Empty icon="Box" title={words ? "Nothing matches." : "No stock yet."} body={words ? "Try other words." : "Stock items are added on the console. Once they're there, record what you use on a job here."} />
      ) : (
        list.map((i, n) => <StockCard key={i.id} orgId={orgId} i={i} index={n} canRun={canRun} myTickets={myTickets} onMoved={onMoved} />)
      )}
    </>
  );
}

function StockCard({ orgId, i, index, canRun, myTickets, onMoved }: { orgId: string; i: StockItem; index: number; canRun: boolean; myTickets: Ticket[]; onMoved: () => Promise<void> }) {
  const [mode, setMode] = useState<"used" | "received" | null>(null);
  const [qty, setQty] = useState("");
  const [ticket, setTicket] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLow = lowStock(i);
  const hue = isLow ? AMBER : color.forest700;

  const save = async () => {
    const n = Number(qty);
    if (!qty || !Number.isFinite(n) || n <= 0) return setError("How many?");
    if (mode === "used" && n > i.onHand) return setError(`There ${i.onHand === 1 ? "is" : "are"} only ${amount(i.onHand, i.unit)} on hand.`);
    setBusy(true);
    setError(null);
    const err = await moveStock(supabase, orgId, i.id, mode!, n, undefined, ticket);
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    setMode(null);
    setQty("");
    setTicket(null);
    await onMoved();
  };

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 35).duration(240)} style={[frostedPaper, { borderRadius: 20, padding: 14, paddingLeft: 18, gap: 8, overflow: "hidden" }]}>
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: hue }} />
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ minWidth: 64 }}>
          <Animated.Text key={i.onHand} entering={FadeIn.duration(320)} style={{ fontFamily: font.mono, fontSize: 26, lineHeight: 30, color: hue }}>
            {amount(i.onHand, "each")}
          </Animated.Text>
          <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>{i.unit === "each" ? "on hand" : `${i.unit} on hand`}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 16, lineHeight: 21, color: color.ink }}>{i.name}</Text>
          {(i.location || i.sku) && <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>{[i.location ? `Kept at ${i.location}` : null, i.sku].filter(Boolean).join(" · ")}</Text>}
          {isLow && <Tag hue={AMBER} text={`Running low${i.reorderAt !== null ? ` · reorder at ${amount(i.reorderAt, i.unit)}` : ""}`} />}
        </View>
      </View>
      {!mode && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Soft label="I used some" onPress={() => (setMode("used"), setError(null))} disabled={i.onHand <= 0} />
          {canRun && <Soft label="Some came in" onPress={() => (setMode("received"), setError(null))} />}
        </View>
      )}
      {mode && (
        <Animated.View entering={FadeIn.duration(180)} style={{ gap: 8 }}>
          <TextInput autoFocus keyboardType="decimal-pad" value={qty} onChangeText={(v) => setQty(v.replace(/[^0-9.]/g, "").slice(0, 10))} placeholder={mode === "used" ? "How many did you use?" : "How many came in?"} placeholderTextColor={color.ink3} accessibilityLabel="How many" style={[inputStyle, { fontFamily: font.mono }]} />
          {mode === "used" && myTickets.length > 0 && (
            <View style={{ gap: 6 }}>
              <T v="label">On which job? (optional)</T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {[null, ...myTickets.slice(0, 20)].map((t) => {
                  const on = ticket === (t?.id ?? null);
                  return (
                    <Pressable key={t?.id ?? "none"} onPress={() => setTicket(t?.id ?? null)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={({ pressed }) => ({ maxWidth: 240, paddingHorizontal: 10, paddingVertical: 7, minHeight: 38, borderRadius: 12, borderWidth: 1, borderColor: on ? color.forest700 : "rgba(16,36,31,0.12)", backgroundColor: on ? "rgba(255,253,249,0.97)" : pressed ? color.sand100 : "rgba(255,255,255,0.75)" })}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>{t ? `SNG-${t.number}` : "No ticket"}</Text>
                      {t && <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>{t.title}</Text>}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
          {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Go label={busy ? "Saving…" : "Save"} onPress={() => void save()} disabled={busy || !qty} />
            <Soft label="Cancel" tone={color.ink3} onPress={() => setMode(null)} />
          </View>
        </Animated.View>
      )}
      {!mode && error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
    </Animated.View>
  );
}
