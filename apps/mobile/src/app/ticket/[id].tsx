import * as Haptics from "@/lib/haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { PhotoTray, VoiceNote, VoiceRecorder } from "@/components/attachments";
import { PersonSelect, TeamStack } from "@/components/person-select";
import { CategoryGrid, PriorityMeter, StatusTrack } from "@/components/pickers";
import { useNow } from "@/components/tickets";
import { Button, Card, ScreenHeader, T } from "@/components/ui";
import { attachFile, fmt, setTeam, loadAttachments, loadDirectory, loadTicket, loadTickets, loadTicketSetup, updateTicket, type Attachment, type LocalFile, type Person, type TicketEvent } from "@/lib/data";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { clock, code, DESKS, duration, FLOW, isOn, PRIORITY, sla, SLA_COLOR, STATUS, type Priority, type Status, type Ticket } from "@/lib/tickets";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ width: "50%", paddingVertical: 8, paddingRight: 8, gap: 3 }}>
      <T v="label">{label}</T>
      {children}
    </View>
  );
}

function SlaPanel({ ticket, now }: { ticket: Ticket; now: number }) {
  const s = sla(ticket, now);
  const c = SLA_COLOR[s.state];
  const fraction = s.fraction;
  const meter = useAnimatedStyle(() => ({ transform: [{ scaleX: withTiming(fraction, { duration: 900 }) }] }));
  const big = s.state === "met" ? "Met" : s.state === "missed" ? "Missed" : clock(s.msLeft);
  const line =
    s.state === "paused"
      ? "Clock paused while we wait on a third party"
      : s.state === "met" || s.state === "missed"
        ? `Closed ${fmt(ticket.closedAt ?? ticket.updatedAt)} · due ${fmt(ticket.slaDueAt)}`
        : s.state === "breached"
          ? `Was due ${fmt(ticket.slaDueAt)}`
          : `Due ${fmt(ticket.slaDueAt)} · ${PRIORITY[ticket.priority].label} = ${duration(Math.round((new Date(ticket.slaDueAt).getTime() - new Date(ticket.createdAt).getTime()) / 60000))}`;
  return (
    <View style={{ backgroundColor: color.forest950, padding: 16, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: color.onDark3, textTransform: "uppercase" }}>SLA {s.state === "breached" ? "breached" : s.state === "risk" ? "at risk" : ""}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: font.monoMedium, fontSize: 26, color: s.state === "ok" || s.state === "paused" || s.state === "met" ? color.paper : c, marginTop: 2 }}>{big}</Text>
        </View>
        <Text numberOfLines={1} style={{ fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase", color: PRIORITY[ticket.priority].tone }}>{PRIORITY[ticket.priority].label}</Text>
      </View>
      <View style={{ height: 6, backgroundColor: "rgba(236,228,211,0.12)" }}>
        <Animated.View style={[{ height: 6, width: "100%", backgroundColor: c, transformOrigin: "left" }, meter]} />
      </View>
      <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.onDark2 }}>{line}</Text>
    </View>
  );
}

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const now = useNow(1000);
  const [ticket, setTicket] = useState<Ticket | null | undefined>(undefined);
  const [events, setEvents] = useState<TicketEvent[]>([]);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [files, setFiles] = useState<Attachment[]>([]);
  const [setup, setSetup] = useState<{ categories: string[]; minutes: Record<Priority, number> } | null>(null);
  const [uploading, setUploading] = useState(0);
  const [pendingPriority, setPendingPriority] = useState<Priority | null>(null);
  const [workload, setWorkload] = useState<Map<string, number>>(new Map());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const orgId = viewer?.workspace?.id;

  const load = useCallback(async () => {
    if (!id || !orgId) return;
    const [r, p, a] = await Promise.all([loadTicket(id), loadDirectory(orgId), loadAttachments(id)]);
    setTicket(r.ticket);
    setEvents(r.events);
    setPeople(p);
    setFiles(a);
  }, [id, orgId]);

  useEffect(() => {
    if (!id || !orgId) return;
    let live = true;
    const reload = () =>
      Promise.all([loadTicket(id), loadDirectory(orgId), loadAttachments(id)]).then(([r, p, a]) => {
        if (!live) return;
        setTicket(r.ticket);
        setEvents(r.events);
        setPeople(p);
        setFiles(a);
      });
    void reload();
    void loadTicketSetup(orgId).then((s) => live && setSetup(s));
    // Workload per person, for the assignee cards.
    void loadTickets(orgId).then((all) => {
      if (!live) return;
      const counts = new Map<string, number>();
      for (const t of all) if (t.status !== "done") for (const id of t.assignees) counts.set(id, (counts.get(id) ?? 0) + 1);
      setWorkload(counts);
    });
    const ch = supabase
      .channel(`ticket:${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tickets", filter: `id=eq.${id}` }, () => void reload())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_events", filter: `ticket_id=eq.${id}` }, () => void reload())
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [id, orgId]);

  async function addFiles(list: LocalFile[]) {
    if (!ticket || !orgId || !list.length) return;
    setUploading((n) => n + list.length);
    for (const f of list) {
      const err = await attachFile(orgId, ticket.id, f);
      setUploading((n) => n - 1);
      if (err) setMsg(err);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await load();
  }

  async function change(patch: Parameters<typeof updateTicket>[1]) {
    if (!ticket) return;
    setBusy(true);
    setMsg(null);
    const err = await updateTicket(ticket.id, patch);
    setBusy(false);
    setMsg(err);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (!err) await load();
  }

  if (ticket === undefined) return <View style={{ flex: 1, backgroundColor: color.sand200 }} />;
  if (!ticket) {
    return (
      <View style={{ flex: 1, backgroundColor: color.sand200, paddingTop: insets.top + 6 }}>
        <ScreenHeader title="Ticket not found" onBack={() => router.back()} />
        <T style={{ padding: 16 }}>It may be in another workspace, or you don&apos;t have access to it.</T>
      </View>
    );
  }

  const desk = DESKS[ticket.desk];
  const isAdmin = viewer?.role === "admin";
  const canMove = isAdmin || isOn(ticket, viewer?.id);
  const who = (pid: string | null) => (pid ? people.get(pid) : undefined);
  const team = (ticket.assignees.length ? ticket.assignees : ticket.assignee ? [ticket.assignee] : []).map((pid) => people.get(pid)).filter((p): p is Person => Boolean(p));
  const logger = who(ticket.createdBy);
  const nameOf = (pid: unknown) => (typeof pid === "string" ? (people.get(pid)?.name ?? "Someone") : "Nobody");

  const describe = (e: TicketEvent) => {
    const d = e.detail;
    if (e.kind === "created") return `logged it as ${PRIORITY[d.priority as Priority]?.label ?? ""}`;
    if (e.kind === "assigned") {
      const added = (d.added as string[] | undefined) ?? (d.to ? [d.to as string] : []);
      const removed = (d.removed as string[] | undefined) ?? [];
      const parts = [added.length ? `put ${added.map((x) => nameOf(x).split(" ")[0]).join(", ")} on it` : "", removed.length ? `took ${removed.map((x) => nameOf(x).split(" ")[0]).join(", ")} off` : ""].filter(Boolean);
      return (parts.join(" and ") || "changed the team") + (d.lead && added.length + removed.length > 0 && (added.length > 1 || removed.length) ? ` · ${nameOf(d.lead).split(" ")[0]} leads` : "");
    }
    if (e.kind === "status") return `moved it to ${STATUS[d.to as Status] ?? d.to}${d.to === "done" ? (d.sla_met === false ? " · SLA missed" : " · SLA met") : ""}`;
    if (e.kind === "priority") return `changed priority to ${PRIORITY[d.to as Priority]?.label ?? d.to}`;
    if (e.kind === "attachment") return d.what === "voice" ? "added a voice note" : "added a photo";
    return e.kind;
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.sand200, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={`${code(ticket.number)} · ${desk.label}`} title={STATUS[ticket.status]} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
        <Animated.View entering={FadeInDown.duration(380)} style={{ flexDirection: "row" }}>
          <View style={{ width: 6, backgroundColor: desk.kit.bg }} />
          <View style={{ flex: 1, paddingLeft: 12 }}>
            <Text style={{ fontFamily: font.display, fontSize: 25, lineHeight: 31, color: color.ink, letterSpacing: -0.3 }}>{ticket.title}</Text>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(380)}>
          <SlaPanel ticket={ticket} now={now} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(140).duration(380)}>
          <Card style={{ paddingHorizontal: 14, paddingVertical: 6, flexDirection: "row", flexWrap: "wrap" }}>
            <Fact label="Client">
              <T v="strong">{ticket.client ?? "None"}</T>
            </Fact>
            <Fact label="Site">
              <T v="strong">{ticket.site ?? "None"}</T>
            </Fact>
            <Fact label="Priority">
              <T v="strong" style={{ color: PRIORITY[ticket.priority].tone }}>
                {PRIORITY[ticket.priority].label}
              </T>
              <T v="small">SLA {duration(setup?.minutes[ticket.priority] ?? PRIORITY[ticket.priority].minutes)}</T>
            </Fact>
            <Fact label="Category">
              <T v="strong">{ticket.category ?? "None"}</T>
            </Fact>
            <Fact label="Logged">
              <T v="strong">{logger?.name.split(" ")[0] ?? "Someone"}</T>
              <T v="small">{fmt(ticket.createdAt)}</T>
            </Fact>
            <Fact label={team.length > 1 ? `On it · ${team.length}` : "On it"}>
              {team.length ? (
                <View style={{ gap: 4 }}>
                  <TeamStack people={team} size={26} max={4} />
                  <T v="strong" numberOfLines={2}>
                    {team.length === 1 ? team[0]!.name : `${team[0]!.name.split(" ")[0]} leads, with ${team.slice(1).map((p) => p.name.split(" ")[0]).join(", ")}`}
                  </T>
                </View>
              ) : (
                <T v="strong" style={{ color: color.sand700 }}>
                  Unassigned
                </T>
              )}
            </Fact>
          </Card>
        </Animated.View>

        {ticket.details ? (
          <Card style={{ padding: 14 }}>
            <T>{ticket.details}</T>
          </Card>
        ) : null}

        <View style={{ gap: 8 }}>
          <T v="label">Status · {STATUS[ticket.status]}</T>
          <StatusTrack flow={FLOW[ticket.desk]} value={ticket.status} disabled={!canMove || busy} onChange={(st) => change({ status: st })} />
          {!canMove && <T v="small">Only the person on this ticket, or an admin, moves its status.</T>}
        </View>

        {isAdmin && (
          <>
            <View style={{ gap: 4 }}>
              <T v="label">Who&apos;s on it · admins</T>
              <PersonSelect
                people={[...people.values()]}
                load={workload}
                desk={ticket.desk}
                value={ticket.assignees}
                lead={ticket.assignee}
                onChange={async (team, lead) => {
                  if (team.join(",") === ticket.assignees.join(",") && lead === ticket.assignee) return;
                  setBusy(true);
                  const err = await setTeam(ticket.id, team, lead);
                  setBusy(false);
                  setMsg(err);
                  void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
                  if (!err) await load();
                }}
                me={viewer?.id ?? ""}
                isAdmin
                disabled={busy}
              />
            </View>
            <View style={{ gap: 8 }}>
              <T v="label">Priority · admins</T>
              <PriorityMeter value={pendingPriority ?? ticket.priority} onChange={setPendingPriority} minutes={(p) => setup?.minutes[p] ?? PRIORITY[p].minutes} start={new Date(ticket.createdAt).getTime()} />
              {pendingPriority && pendingPriority !== ticket.priority && (
                <Animated.View entering={FadeInDown.duration(220)} style={{ flexDirection: "row", gap: 8 }}>
                  <Button style={{ flex: 1 }} label={`Set to ${PRIORITY[pendingPriority].label}`} icon="Check" disabled={busy} onPress={async () => {
                    await change({ priority: pendingPriority });
                    setPendingPriority(null);
                  }} />
                  <Button label="Keep" tone="ghost" onPress={() => setPendingPriority(null)} />
                </Animated.View>
              )}
            </View>
            {setup && setup.categories.length > 0 && (
              <View style={{ gap: 8 }}>
                <T v="label">Category · admins</T>
                <CategoryGrid categories={setup.categories} value={ticket.category} disabled={busy} onChange={(c) => c !== ticket.category && change({ category: c })} />
              </View>
            )}
          </>
        )}

        {msg && (
          <Animated.View entering={FadeIn} style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", padding: 10 }}>
            <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{msg}</Text>
          </Animated.View>
        )}

        <View style={{ gap: 8 }}>
          <T v="label">Photos & voice notes{uploading ? ` · uploading ${uploading}…` : ""}</T>
          {files.some((f) => f.kind === "photo") && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {files
                .filter((f) => f.kind === "photo" && f.url)
                .map((f) => (
                  <Animated.View key={f.id} entering={FadeIn.duration(220)}>
                    <Image source={{ uri: f.url! }} style={{ width: 104, height: 104, backgroundColor: color.sand300 }} contentFit="cover" transition={200} />
                  </Animated.View>
                ))}
            </View>
          )}
          {files
            .filter((f) => f.kind === "voice" && f.url)
            .map((f) => (
              <VoiceNote key={f.id} uri={f.url!} durationMs={f.durationMs} label={`${f.by ? (people.get(f.by)?.name.split(" ")[0] ?? "Someone") : "Someone"} · ${fmt(f.at)}`} />
            ))}
          <PhotoTray photos={[]} onChange={(p) => void addFiles(p)} onError={setMsg} />
          <VoiceRecorder onDone={(f) => void addFiles([f])} onError={setMsg} />
        </View>

        <View style={{ gap: 6 }}>
          <T v="label">History</T>
          {events.map((e, i) => (
            <Animated.View key={e.id} entering={FadeInDown.delay(Math.min(i, 8) * 40).duration(320)} layout={LinearTransition} style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ alignItems: "center", width: 12 }}>
                <View style={{ width: 9, height: 9, marginTop: 5, backgroundColor: i === 0 ? color.forest700 : color.sand400 }} />
                {i < events.length - 1 && <View style={{ flex: 1, width: 1, backgroundColor: color.sand300 }} />}
              </View>
              <View style={{ flex: 1, paddingBottom: 12 }}>
                <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink2 }}>
                  <Text style={{ fontFamily: font.uiSemibold, color: color.ink }}>{e.actor ? nameOf(e.actor) : "Snaglist"}</Text> {describe(e)}
                </Text>
                <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3, marginTop: 2 }}>{fmt(e.at)}</Text>
              </View>
            </Animated.View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
