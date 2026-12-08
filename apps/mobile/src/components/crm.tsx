import * as Haptics from "@/lib/haptics";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Icon, T } from "@/components/ui";
import {
  ACTIVITY_KIND,
  HEALTH,
  loadActivities,
  loadMyFollowUps,
  logActivity,
  setFollowUpDone,
  updateAsset,
  type Activity,
  type ActivityKind,
  type AssetHealth,
  type Client,
  type FollowUp,
  type SiteAsset,
} from "@/lib/clients";
import { fmt, type Person } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { duration, PRIORITIES, PRIORITY } from "@/lib/tickets";
import { frostedPaper, glassBackdrop } from "@/components/glass";

/*
 * CRM phase 2 on the phone: a client's service terms, the relationship
 * log (log a call or visit in a few taps, with a follow-up), equipment at
 * each site (set its health, mark it serviced while on site), and your
 * follow-ups on Today. The database decides who may do what.
 */

const daysUntil = (day: string, now: number) => {
  const [y, m, d] = day.split("-").map(Number);
  const n = new Date(now);
  return Math.round((Date.UTC(y!, (m ?? 1) - 1, d ?? 1) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 86400000);
};

/* ── Service terms ───────────────────────────────────────── */

export function ServiceCard({ client, workspace, now }: { client: Client; workspace: Partial<Record<string, number>>; now: number }) {
  const t = client.terms;
  if (!t) {
    return (
      <Card style={{ padding: 12 }}>
        <T v="small">No contract on file: their tickets use the workspace&apos;s SLA times.</T>
      </Card>
    );
  }
  const left = t.endsOn ? daysUntil(t.endsOn, now) : null;
  return (
    <Card style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T v="strong">{t.contract}</T>
          <T v="small">{t.supportHours ?? "Office hours"}</T>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <T v="label">{t.endsOn ? "Ends" : "Runs"}</T>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: left !== null && left <= 30 ? color.risk : color.ink }}>{t.endsOn ? (left !== null && left >= 0 ? `${left} days` : "Ended") : "Until cancelled"}</Text>
        </View>
      </View>
      {left !== null && left >= 0 && left <= 60 && (
        <View style={{ borderLeftWidth: 2, borderLeftColor: color.risk, backgroundColor: color.amberBg, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 }}>
          <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.amberInk }}>{t.renewal === "auto" ? `Renews in ${left} days.` : `Ends in ${left} days: talk to them about renewing.`}</Text>
        </View>
      )}
      <View style={{ gap: 4 }}>
        <T v="label">SLA for their tickets</T>
        {PRIORITIES.map((p) => {
          const own = t.slaMinutes[p];
          const base = workspace[p] ?? PRIORITY[p].minutes;
          return (
            <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ width: 8, height: 8, backgroundColor: PRIORITY[p].tone, borderRadius: 2 }} />
              <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>{PRIORITY[p].label}</Text>
              <Text style={{ fontFamily: own ? font.monoMedium : font.mono, fontSize: 12, color: own ? color.forest800 : color.ink3 }}>{duration(own ?? base)}</Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/* ── The relationship log ────────────────────────────────── */

function quickFollowUp(days: number) {
  const d = new Date(Date.now() + days * 86400000);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

function LogSheet({ open, client, orgId, onClose, onDone }: { open: boolean; client: Client; orgId: string; onClose: () => void; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<ActivityKind>("call");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [summary, setSummary] = useState("");
  const [contactId, setContactId] = useState<string | null>(client.contacts.find((k) => k.isPrimary)?.id ?? null);
  const [follow, setFollow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chip = (on: boolean, tone: string = color.forest700) => ({ paddingHorizontal: 12, height: 38, justifyContent: "center" as const, borderWidth: 1, borderColor: on ? tone : color.sand300, backgroundColor: on ? tone : color.paper, borderRadius: 12 });
  const save = async () => {
    setBusy(true);
    setError(null);
    const err = await logActivity(orgId, client.id, { kind, direction, summary, contactId, followUpAt: follow ? quickFollowUp(follow) : null });
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    setSummary("");
    setFollow(null);
    onDone();
  };
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: "rgba(10,33,28,0.45)" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior="padding">
          <Animated.View entering={SlideInDown.duration(280)} style={{ ...glassBackdrop, padding: 16, paddingBottom: insets.bottom + 16, gap: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
            <T v="label">Log with {client.name}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(Object.keys(ACTIVITY_KIND) as ActivityKind[]).map((k) => (
                <Pressable key={k} onPress={() => (void Haptics.selectionAsync(), setKind(k))} style={chip(kind === k, ACTIVITY_KIND[k].tone)}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: kind === k ? color.paper : color.ink }}>{ACTIVITY_KIND[k].label}</Text>
                </Pressable>
              ))}
            </View>
            {(kind === "call" || kind === "email") && (
              <View style={{ flexDirection: "row", gap: 6 }}>
                {(["in", "out"] as const).map((d) => (
                  <Pressable key={d} onPress={() => setDirection(d)} style={[chip(direction === d), { flex: 1, alignItems: "center" }]}>
                    <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: direction === d ? color.paper : color.ink2 }}>{d === "in" ? "They reached us" : "We reached them"}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <TextInput
              autoFocus
              value={summary}
              onChangeText={setSummary}
              maxLength={200}
              placeholder="What was it about?"
              placeholderTextColor="#9aa39f"
              style={{ minHeight: 50, borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, paddingHorizontal: 12, fontFamily: font.ui, fontSize: 16, color: color.ink, borderRadius: 16 }}
            />
            {client.contacts.length > 0 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {client.contacts.map((k) => (
                  <Pressable key={k.id} onPress={() => setContactId(contactId === k.id ? null : k.id)} style={chip(contactId === k.id)}>
                    <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: contactId === k.id ? color.paper : color.ink2 }}>With {k.name.split(" ")[0]}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={{ gap: 6 }}>
              <T v="label">Follow up</T>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {([
                  [null, "No"],
                  [1, "Tomorrow"],
                  [3, "In 3 days"],
                  [7, "Next week"],
                ] as [number | null, string][]).map(([d, label]) => (
                  <Pressable key={label} onPress={() => setFollow(d)} style={[chip(follow === d), { flex: 1, alignItems: "center", paddingHorizontal: 4 }]}>
                    <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: follow === d ? color.paper : color.ink2 }}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {error && <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{error}</Text>}
            <Button label={busy ? "Saving…" : "Log it"} icon="Check" disabled={busy || summary.trim().length < 2} onPress={() => void save()} />
          </Animated.View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

let logSeq = 0;

export function ActivityLog({ client, orgId, me, isAdmin, people, now }: { client: Client; orgId: string; me: string; isAdmin: boolean; people: Map<string, Person>; now: number }) {
  const [list, setList] = useState<Activity[]>([]);
  const [open, setOpen] = useState(false);
  const reload = useCallback(() => void loadActivities(client.id).then(setList), [client.id]);
  useEffect(() => {
    let alive = true;
    void loadActivities(client.id).then((a) => alive && setList(a));
    const ch = supabase
      .channel(`activities:${client.id}:${++logSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_activities", filter: `client_id=eq.${client.id}` }, () => void loadActivities(client.id).then((a) => alive && setList(a)))
      .subscribe();
    return () => {
      alive = false;
      void supabase.removeChannel(ch);
    };
  }, [client.id]);
  const name = (id: string | null) => (id ? (people.get(id)?.name.split(" ")[0] ?? "Someone") : "Someone");
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T v="label">Relationship · {list.length}</T>
        <Pressable onPress={() => setOpen(true)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="Plus" size={15} color={color.forest700} />
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.forest700 }}>Log</Text>
        </Pressable>
      </View>
      {list.length === 0 && <T v="small">Nothing logged yet. Log calls, visits and meetings so the next person knows the story.</T>}
      {list.slice(0, 12).map((a, i) => {
        const late = a.followUpAt && !a.followUpDoneAt && new Date(a.followUpAt).getTime() < now;
        const canTick = a.followUpOwner === me || a.createdBy === me || isAdmin;
        return (
          <Animated.View key={a.id} entering={FadeInDown.delay(Math.min(i, 8) * 30).duration(260)} layout={LinearTransition}>
            <Card style={{ padding: 12, gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ paddingHorizontal: 6, paddingVertical: 2, backgroundColor: ACTIVITY_KIND[a.kind].tone, borderRadius: 7 }}>
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 9.5, letterSpacing: 0.6, color: color.paper, textTransform: "uppercase" }}>{ACTIVITY_KIND[a.kind].label}</Text>
                </View>
                <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3 }}>
                  {name(a.createdBy)} · {fmt(a.happenedAt)}
                </Text>
              </View>
              <T v="strong">{a.summary}</T>
              {a.body ? <T v="small">{a.body}</T> : null}
              {a.followUpAt && (
                <Pressable
                  disabled={!canTick}
                  onPress={async () => {
                    void Haptics.selectionAsync();
                    await setFollowUpDone(a.id, !a.followUpDoneAt);
                    reload();
                  }}
                  style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, borderColor: a.followUpDoneAt ? color.sand300 : late ? color.breach : color.forest200, backgroundColor: a.followUpDoneAt ? color.paper : late ? "#fbe9e6" : color.forest50, borderRadius: 7 }}
                >
                  <View style={{ width: 16, height: 16, borderWidth: 1, borderColor: a.followUpDoneAt ? color.forest700 : color.ink3, backgroundColor: a.followUpDoneAt ? color.forest700 : color.paper, alignItems: "center", justifyContent: "center", borderRadius: 5 }}>
                    {a.followUpDoneAt ? <Icon name="Check" size={11} color={color.paper} strokeWidth={2.4} /> : null}
                  </View>
                  <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: a.followUpDoneAt ? color.ink3 : late ? color.breach : color.forest800, textDecorationLine: a.followUpDoneAt ? "line-through" : "none" }}>
                    Follow up {fmt(a.followUpAt)} · {name(a.followUpOwner)}
                    {late ? " · overdue" : ""}
                  </Text>
                </Pressable>
              )}
            </Card>
          </Animated.View>
        );
      })}
      <LogSheet key={String(open)} open={open} client={client} orgId={orgId} onClose={() => setOpen(false)} onDone={() => (setOpen(false), reload())} />
    </View>
  );
}

/* ── Equipment at a site ─────────────────────────────────── */

export function AssetList({ assets }: { assets: SiteAsset[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!assets.length) return null;
  const set = async (a: SiteAsset, patch: { health?: AssetHealth; servicedToday?: boolean }) => {
    setBusy(true);
    const err = await updateAsset(a.id, patch);
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
  };
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: color.sand300, paddingTop: 6, gap: 2 }}>
      <T v="label">Equipment · {assets.length}</T>
      {assets.map((a) => (
        <View key={a.id}>
          <Pressable onPress={() => setOpenId(openId === a.id ? null : a.id)} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7 }}>
            <View style={{ width: 9, height: 9, backgroundColor: HEALTH[a.health].tone, borderRadius: 3 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.ink }}>
                {a.name}
              </Text>
              <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3 }}>
                {[a.makeModel, a.serial ? `S/N ${a.serial}` : null].filter(Boolean).join(" · ") || "No model or serial"}
              </Text>
            </View>
            <Icon name="ChevronRight" size={16} color={color.ink3} />
          </Pressable>
          {openId === a.id && (
            <Animated.View entering={FadeInDown.duration(200)} style={{ gap: 6, paddingBottom: 8 }}>
              {a.notes ? <T v="small">{a.notes}</T> : null}
              <View style={{ flexDirection: "row", gap: 6 }}>
                {(Object.keys(HEALTH) as AssetHealth[]).map((h) => (
                  <Pressable key={h} disabled={busy} onPress={() => void set(a, { health: h })} style={{ flex: 1, height: 38, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: HEALTH[h].tone, backgroundColor: a.health === h ? HEALTH[h].tone : color.paper, borderRadius: 12 }}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: a.health === h ? color.paper : HEALTH[h].tone }}>
                      {HEALTH[h].label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable disabled={busy} onPress={() => void set(a, { servicedToday: true })} style={{ height: 38, alignItems: "center", justifyContent: "center", borderWidth: 1, ...frostedPaper, borderRadius: 12 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>{a.lastServiceOn ? `Serviced today (last ${a.lastServiceOn})` : "Serviced today"}</Text>
              </Pressable>
            </Animated.View>
          )}
        </View>
      ))}
    </View>
  );
}

/* ── Your follow-ups, on Today ───────────────────────────── */

let followSeq = 0;

export function FollowUpsCard({ orgId, me, now }: { orgId: string; me: string; now: number }) {
  const [list, setList] = useState<FollowUp[]>([]);
  useEffect(() => {
    let alive = true;
    const reload = () => void loadMyFollowUps(orgId, me).then((f) => alive && setList(f));
    reload();
    const ch = supabase
      .channel(`follow-ups:${orgId}:${++followSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_activities", filter: `org_id=eq.${orgId}` }, reload)
      .subscribe();
    return () => {
      alive = false;
      void supabase.removeChannel(ch);
    };
  }, [orgId, me]);
  if (!list.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <T v="label">Your follow-ups · {list.length}</T>
      {list.map((f) => {
        const late = new Date(f.at).getTime() < now;
        return (
          <Card key={f.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10 }}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel="Mark done"
              hitSlop={8}
              onPress={async () => {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                await setFollowUpDone(f.id, true);
                setList((l) => l.filter((x) => x.id !== f.id));
              }}
              style={{ width: 24, height: 24, borderWidth: 1.5, borderColor: color.ink3, backgroundColor: color.paper, borderRadius: 8 }}
            />
            <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: "/client/[id]", params: { id: f.clientId } })}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink }}>
                {f.summary}
              </Text>
              <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                {f.clientName} · {ACTIVITY_KIND[f.kind].label.toLowerCase()}
              </Text>
            </Pressable>
            <Text style={{ fontFamily: late ? font.monoMedium : font.mono, fontSize: 11, color: late ? color.breach : color.ink3 }}>{late ? "overdue" : fmt(f.at)}</Text>
          </Card>
        );
      })}
    </View>
  );
}
