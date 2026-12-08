import { goBack } from "@/lib/nav";
import * as Haptics from "@/lib/haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { PhotoTray, VoiceNote, VoiceRecorder } from "@/components/attachments";
import { PersonSelect, TeamStack } from "@/components/person-select";
import { CategoryGrid, PriorityMeter } from "@/components/pickers";
import { MovePanel, SlaClock, span, UpdateComposer } from "@/components/ticket-work";
import { SignoffCard } from "@/components/signoff-card";
import { CustomerLink } from "@/components/customer-link";
import { PrivateTag, TicketPrivacyCard } from "@/components/private-picker";
import { useNow } from "@/components/tickets";
import { Button, Card, Icon, ScreenHeader, T } from "@/components/ui";
import { attachFile, fmt, setTeam, loadAttachments, loadDirectory, loadTicket, loadTickets, loadTicketSetup, updateTicket, type Attachment, type LocalFile, type Person, type TicketEvent } from "@/lib/data";
import { useAuth } from "@/lib/session";
import { loadClient, type Client } from "@/lib/clients";
import { supabase, topic } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { canMoveTicket, code, DESKS, duration, PRIORITY, STATUS, type Priority, type Status, type Ticket } from "@/lib/tickets";
import { glassBackdrop } from "@/components/glass";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ width: "50%", paddingVertical: 8, paddingRight: 8, gap: 3 }}>
      <T v="label">{label}</T>
      {children}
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
  // The client record behind the ticket: who called, the site, how to get in.
  const [clientRec, setClientRec] = useState<Client | null>(null);
  const clientId = ticket?.clientId;
  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    void loadClient(clientId).then((c) => alive && setClientRec(c));
    return () => {
      alive = false;
    };
  }, [clientId]);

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
      .channel(topic(`ticket:${id}`))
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

  if (ticket === undefined) return <View style={{ flex: 1, ...glassBackdrop }} />;
  if (!ticket) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader title="Ticket not found" onBack={() => goBack()} />
        <T style={{ padding: 16 }}>It may be in another workspace, or you don&apos;t have access to it.</T>
      </View>
    );
  }

  const desk = DESKS[ticket.desk];
  const isAdmin = viewer?.role === "admin";
  const canMove = Boolean(viewer?.id) && canMoveTicket(ticket, viewer?.id, isAdmin);
  const lastMove = events.find((e) => e.kind === "status");
  const sinceMs = new Date(lastMove?.at ?? ticket.createdAt).getTime();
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
    if (e.kind === "update") return "posted an update";
    if (e.kind === "waiting") return `updated the wait: ${d.waiting_on ?? ""}${d.waiting_ref ? ` · ref ${d.waiting_ref}` : ""}`;
    if (e.kind === "resolution") return "edited the resolution";
    if (e.kind === "sla_risk") return "warned the team: SLA at risk";
    if (e.kind === "sla_breached") return "flagged it: SLA breached";
    if (e.kind === "status") {
      const facts = [
        typeof d.waited_min === "number" ? `waited ${span(d.waited_min)}${d.waited_on ? ` on ${d.waited_on}` : ""}` : "",
        d.to === "third_party" || d.to === "waiting_client" ? `on ${d.waiting_on ?? (d.to === "third_party" ? "a third party" : "the client")}${d.waiting_ref ? ` · ref ${d.waiting_ref}` : ""}` : "",
        d.to === "done" ? (d.sla_met === false ? `SLA missed${typeof d.margin_min === "number" ? ` by ${span(-d.margin_min)}` : ""}` : `SLA met${typeof d.margin_min === "number" ? ` with ${span(d.margin_min)} spare` : ""}`) : "",
      ].filter(Boolean);
      const head = d.reopened ? `reopened it as ${STATUS[d.to as Status] ?? d.to}` : d.to === "done" ? "closed it" : `moved it to ${STATUS[d.to as Status] ?? d.to}`;
      return head + (facts.length ? ` · ${facts.join(" · ")}` : "");
    }
    if (e.kind === "priority") return `changed priority to ${PRIORITY[d.to as Priority]?.label ?? d.to}`;
    if (e.kind === "customer_link") return d.action === "revoked" ? "stopped the customer link" : d.action === "renewed" ? "sent the customer a new link" : "shared the ticket with the customer";
    if (e.kind === "customer_message") return d.from_customer ? "(customer) wrote through their link" : "wrote to the customer";
    if (e.kind === "signoff") return d.signed ? `collected the client's signature from ${d.name ?? "the client"}${typeof d.rating === "number" ? ` · rated ${d.rating}/5` : ""}` : `closed it without a client signature · ${d.no_signature ?? ""}`;
    if (e.kind === "privacy") {
      const added = (d.added as string[] | undefined) ?? [];
      const head = d.private ? (d.was_private ? "changed who can see it" : "made it private") : "opened it to everyone";
      return head + (d.private && added.length ? ` · shared with ${added.map((x) => nameOf(x).split(" ")[0]).join(", ")}` : "");
    }
    if (e.kind === "attachment") return d.what === "voice" ? "added a voice note" : "added a photo";
    return e.kind;
  };

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={`${code(ticket.number)} · ${desk.label}`} title={STATUS[ticket.status]} onBack={() => goBack()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
        <Animated.View entering={FadeInDown.duration(380)} style={{ flexDirection: "row" }}>
          <View style={{ width: 6, borderRadius: 3, backgroundColor: desk.kit.bg }} />
          <View style={{ flex: 1, paddingLeft: 12 }}>
            <Text style={{ fontFamily: font.display, fontSize: 25, lineHeight: 31, color: color.ink, letterSpacing: -0.3 }}>{ticket.title}</Text>
            {ticket.private && (
              <View style={{ marginTop: 6 }}>
                <PrivateTag size="normal" />
              </View>
            )}
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(380)}>
          <SlaClock ticket={ticket} now={now} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(140).duration(380)}>
          <Card style={{ paddingHorizontal: 14, paddingVertical: 6, flexDirection: "row", flexWrap: "wrap" }}>
            <Fact label="Client">
              {ticket.clientId ? (
                <Pressable onPress={() => router.push({ pathname: "/client/[id]", params: { id: ticket.clientId! } })} hitSlop={6}>
                  <T v="strong" style={{ color: color.forest700, textDecorationLine: "underline" }}>
                    {ticket.client ?? "Client"}
                  </T>
                </Pressable>
              ) : (
                <T v="strong">{ticket.client ?? "None"}</T>
              )}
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
                  <T v="strong">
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

        {(() => {
          const c = clientRec && clientRec.id === ticket.clientId ? clientRec : null;
          const caller = c?.contacts.find((k) => k.id === ticket.contactId);
          const site = c?.sites.find((x) => x.id === ticket.siteId);
          if (!caller && !site?.access && !site?.address) return null;
          return (
            <Animated.View entering={FadeInDown.delay(160).duration(380)}>
              <Card style={{ padding: 12, gap: 10 }}>
                {caller && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <T v="label">Who called</T>
                      <T v="strong">
                        {caller.name}
                        {caller.role ? <Text style={{ fontFamily: font.ui, color: color.ink3 }}>{` · ${caller.role}`}</Text> : null}
                      </T>
                      {caller.phone ? <Text style={{ fontFamily: font.mono, fontSize: 12, color: color.ink2 }}>{caller.phone}</Text> : null}
                    </View>
                    {caller.phone && (
                      <Pressable onPress={() => void Linking.openURL(`tel:${caller.phone!.replace(/[\s]+/g, "")}`)} accessibilityLabel={`Call ${caller.name}`} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 14 }}>
                        <Icon name="Phone" size={19} color={color.paper} />
                      </Pressable>
                    )}
                  </View>
                )}
                {site && (site.address || site.access) ? (
                  <View style={{ gap: 4, borderTopWidth: caller ? 1 : 0, borderTopColor: color.sand300, paddingTop: caller ? 10 : 0 }}>
                    <T v="label">{site.name}</T>
                    {site.address ? <T v="small">{[site.address, site.suburb].filter(Boolean).join(", ")}</T> : null}
                    {site.access ? (
                      <View style={{ borderLeftWidth: 2, borderLeftColor: color.sand400, backgroundColor: color.sand50, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 }}>
                        <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>Getting in: {site.access}</Text>
                      </View>
                    ) : null}
                    {site.lat !== null && site.lng !== null && (
                      <Pressable onPress={() => void Linking.openURL(`geo:${site.lat},${site.lng}?q=${site.lat},${site.lng}(${encodeURIComponent(site.name)})`)} style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 10, borderWidth: 1, borderColor: color.sand300, marginTop: 2, borderRadius: 12 }}>
                        <Icon name="Navigate" size={15} color={color.forest700} />
                        <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>Open in Maps</Text>
                      </Pressable>
                    )}
                  </View>
                ) : null}
              </Card>
            </Animated.View>
          );
        })()}

        {ticket.details ? (
          <Card style={{ padding: 14 }}>
            <T>{ticket.details}</T>
          </Card>
        ) : null}

        <SignoffCard ticketId={ticket.id} refreshKey={`${ticket.status}-${events.length}`} people={people} closed={ticket.status === "done"} canCollect={canMove} />
        {orgId && (
          <CustomerLink ticket={ticket} orgId={orgId} canShare={canMove} refreshKey={`${ticket.status}-${events.length}`} contactName={clientRec && clientRec.id === ticket.clientId ? clientRec.contacts.find((k) => k.id === ticket.contactId)?.name : undefined} />
        )}

        <Animated.View entering={FadeInDown.delay(180).duration(380)}>
          <MovePanel key={`${ticket.id}-${ticket.status}`} ticket={ticket} canMove={canMove} now={now} sinceMs={sinceMs} people={people} onMoved={() => void load()} />
        </Animated.View>

        <TicketPrivacyCard key={`${ticket.id}-${ticket.private}-${ticket.viewers.join(".")}`} ticket={ticket} people={people} me={viewer?.id ?? ""} canEdit={Boolean(viewer?.id) && (ticket.createdBy === viewer?.id || isAdmin)} onSaved={() => void load()} />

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
          <Animated.View entering={FadeIn} style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", padding: 10, borderRadius: 12 }}>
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
                    <Image source={{ uri: f.url! }} style={{ width: 104, height: 104, backgroundColor: color.sand300, borderRadius: 16 }} contentFit="cover" transition={200} />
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

        <UpdateComposer ticketId={ticket.id} onPosted={() => void load()} />

        <View style={{ gap: 6 }}>
          <T v="label">History</T>
          {events.map((e, i) => (
            <Animated.View key={e.id} entering={FadeInDown.delay(Math.min(i, 8) * 40).duration(320)} layout={LinearTransition} style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ alignItems: "center", width: 12 }}>
                <View style={{ width: 9, height: 9, marginTop: 5, backgroundColor: i === 0 ? color.forest700 : color.sand400, borderRadius: 3 }} />
                {i < events.length - 1 && <View style={{ flex: 1, width: 1, backgroundColor: color.sand300 }} />}
              </View>
              <View style={{ flex: 1, paddingBottom: 12 }}>
                <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink2 }}>
                  <Text style={{ fontFamily: font.uiSemibold, color: color.ink }}>{e.actor ? nameOf(e.actor) : e.kind === "customer_message" && typeof e.detail.name === "string" ? e.detail.name : "Snaglist"}</Text> {describe(e)}
                </Text>
                {(() => {
                  const q = e.kind === "update" ? e.detail.body : e.kind === "status" ? (e.detail.to === "done" ? e.detail.resolution : e.detail.note) : e.kind === "resolution" ? e.detail.resolution : e.kind === "waiting" ? e.detail.note : e.kind === "signoff" ? e.detail.comment : e.kind === "customer_message" ? e.detail.body : undefined;
                  return typeof q === "string" && q ? (
                    <View style={{ marginTop: 6, borderLeftWidth: 2, borderLeftColor: e.kind === "update" ? color.forest700 : color.sand400, backgroundColor: e.kind === "update" ? color.paper : color.sand50, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 12 }}>
                      <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink2 }}>{q}</Text>
                    </View>
                  ) : null;
                })()}
                <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3, marginTop: 4 }}>{fmt(e.at)}</Text>
              </View>
            </Animated.View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
