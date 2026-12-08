import { goBack } from "@/lib/nav";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClientMark } from "@/components/client-picker";
import { ActivityLog, AssetList, ServiceCard } from "@/components/crm";
import { TicketRow, useNow } from "@/components/tickets";
import { Button, Card, Icon, ScreenHeader, T, type IconName } from "@/components/ui";
import { CLIENT_STATUS, loadClient, monogramOf, type Client } from "@/lib/clients";
import { loadDirectory, loadTicketSetup, loadTickets, type Person } from "@/lib/data";
import { kitFor } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { isOpen, type Ticket } from "@/lib/tickets";
import { glassBackdrop } from "@/components/glass";

/*
 * A client on the phone: who they are, who to call there, their sites
 * (address, hours, how to get in, open in the maps app), and every ticket.
 * Before a site visit, everything a technician needs is one tap away.
 */

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 12, borderWidth: 1, borderColor: color.sand300, backgroundColor: pressed ? color.sand100 : color.paper, borderRadius: 12 })}>
      <Icon name={icon} size={15} color={color.forest700} />
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink }}>{label}</Text>
    </Pressable>
  );
}

const call = (phone: string) => void Linking.openURL(`tel:${phone.replace(/\s+/g, "")}`);
const mail = (email: string) => void Linking.openURL(`mailto:${email}`);

export default function ClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const now = useNow(30000);
  const [client, setClient] = useState<Client | null | undefined>(undefined);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [sla, setSla] = useState<Partial<Record<string, number>>>({});

  useEffect(() => {
    if (!id || !orgId) return;
    let live = true;
    const reload = () =>
      Promise.all([loadClient(id), loadTickets(orgId), loadDirectory(orgId)]).then(([c, t, p]) => {
        if (!live) return;
        setClient(c);
        setTickets(t.filter((x) => x.clientId === id));
        setPeople(p);
      });
    void reload();
    void loadTicketSetup(orgId).then((s) => live && setSla(s.minutes));
    const ch = supabase
      .channel(`client:${id}:${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "clients", filter: `id=eq.${id}` }, () => void reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "client_contacts", filter: `client_id=eq.${id}` }, () => void reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "client_sites", filter: `client_id=eq.${id}` }, () => void reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `client_id=eq.${id}` }, () => void reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "site_assets", filter: `client_id=eq.${id}` }, () => void reload())
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [id, orgId]);

  if (client === undefined) return <View style={{ flex: 1, ...glassBackdrop }} />;
  if (!client) {
    return (
      <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
        <ScreenHeader title="Client not found" onBack={() => goBack()} />
        <T style={{ padding: 16 }}>It may have been archived, or it&apos;s in another workspace.</T>
      </View>
    );
  }

  const open = tickets.filter(isOpen);
  const closed = tickets.filter((t) => !isOpen(t) && t.slaMet !== null);
  const met = closed.length ? Math.round((closed.filter((t) => t.slaMet).length / closed.length) * 100) : null;
  const manager = client.manager ? people.get(client.manager) : undefined;
  const status = CLIENT_STATUS[client.status];

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow={client.industry ?? "Client"} title={client.name} onBack={() => goBack()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 + insets.bottom }}>
        <Animated.View entering={FadeInDown.duration(360)}>
          <Card style={{ padding: 14, gap: 12 }}>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <ClientMark id={client.id} name={client.name} size={54} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ width: 7, height: 7, backgroundColor: status.tone, borderRadius: 2 }} />
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase", color: status.tone }}>{status.label}</Text>
                  {client.tags.map((t) => (
                    <Text key={t} style={{ fontFamily: font.mono, fontSize: 9.5, color: color.ink2, borderWidth: 1, borderColor: color.sand300, paddingHorizontal: 4, borderRadius: 7 }}>
                      {t.toUpperCase()}
                    </Text>
                  ))}
                </View>
                <T v="small">{[client.since ? `Client since ${client.since.slice(0, 4)}` : null, client.address].filter(Boolean).join(" · ") || "No details yet"}</T>
                <T v="small">Account manager: {manager?.name ?? "nobody yet"}</T>
              </View>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {client.phone && <Action icon="Phone" label={client.phone} onPress={() => call(client.phone!)} />}
              {client.email && <Action icon="Mail" label="Email" onPress={() => mail(client.email!)} />}
            </View>
            <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: color.sand300, paddingTop: 10 }}>
              {[
                ["Open", String(open.length)],
                ["All tickets", String(tickets.length)],
                ["SLA met", met === null ? "—" : `${met}%`],
                ["Sites", String(client.sites.length)],
              ].map(([k, v]) => (
                <View key={k} style={{ flex: 1 }}>
                  <T v="label">{k}</T>
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 18, color: color.ink, marginTop: 2 }}>{v}</Text>
                </View>
              ))}
            </View>
            {client.notes ? <T>{client.notes}</T> : null}
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).duration(360)} style={{ gap: 8 }}>
          <T v="label">Service</T>
          <ServiceCard client={client} workspace={sla} now={now} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(360)} style={{ gap: 8 }}>
          <T v="label">Who we talk to</T>
          {client.contacts.length ? (
            client.contacts.map((k) => (
              <Card key={k.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10 }}>
                <View style={{ width: 38, height: 38, backgroundColor: kitFor(k.id).bg, alignItems: "center", justifyContent: "center", borderRadius: 12 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: kitFor(k.id).fg }}>{monogramOf(k.name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>
                    {k.name}
                    {k.isPrimary ? <Text style={{ fontFamily: font.monoMedium, fontSize: 9, color: color.forest700 }}>{"  PRIMARY"}</Text> : null}
                  </Text>
                  <T v="small">
                    {[k.role, k.phone].filter(Boolean).join(" · ") || "No details"}
                  </T>
                </View>
                {k.phone && (
                  <Pressable onPress={() => call(k.phone!)} accessibilityLabel={`Call ${k.name}`} hitSlop={6} style={{ width: 42, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 13 }}>
                    <Icon name="Phone" size={18} color={color.paper} />
                  </Pressable>
                )}
              </Card>
            ))
          ) : (
            <T v="small">No contacts yet. They&apos;re added when someone logs a call for this client.</T>
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(140).duration(360)} style={{ gap: 8 }}>
          <T v="label">Sites</T>
          {client.sites.length ? (
            client.sites.map((s) => {
              const here = open.filter((t) => t.siteId === s.id).length;
              return (
                <Card key={s.id} style={{ padding: 12, gap: 6 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="Pin" size={17} color={here ? color.risk : color.forest700} />
                    <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>{s.name}</Text>
                    <Text style={{ fontFamily: font.mono, fontSize: 11, color: here ? color.ink : color.ink3 }}>{here ? `${here} open` : "clear"}</Text>
                  </View>
                  {(s.address || s.suburb) && <T v="small">{[s.address, s.suburb].filter(Boolean).join(", ")}</T>}
                  {s.hours && <T v="small">{s.hours}</T>}
                  {s.access ? (
                    <View style={{ borderLeftWidth: 2, borderLeftColor: color.sand400, backgroundColor: color.sand50, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 }}>
                      <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>Getting in: {s.access}</Text>
                    </View>
                  ) : null}
                  <AssetList assets={s.assets} />
                  {s.lat !== null && s.lng !== null && (
                    <View style={{ flexDirection: "row", marginTop: 2 }}>
                      <Action icon="Navigate" label="Open in Maps" onPress={() => void Linking.openURL(`geo:${s.lat},${s.lng}?q=${s.lat},${s.lng}(${encodeURIComponent(`${client.name} · ${s.name}`)})`)} />
                    </View>
                  )}
                </Card>
              );
            })
          ) : (
            <T v="small">No sites yet.</T>
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(170).duration(360)}>
          <ActivityLog client={client} orgId={orgId!} me={viewer?.id ?? ""} isAdmin={viewer?.role === "admin"} people={people} now={now} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(200).duration(360)} style={{ gap: 8 }}>
          <T v="label">
            Tickets · {open.length} open · {tickets.length} in all
          </T>
          {tickets
            .slice()
            .sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || b.createdAt.localeCompare(a.createdAt))
            .slice(0, 30)
            .map((t) => (
              <TicketRow key={t.id} ticket={t} now={now} people={people} onPress={() => router.push(`/ticket/${t.id}`)} />
            ))}
          {!tickets.length && <T v="small">No tickets yet.</T>}
        </Animated.View>

        <Button label="Log a call for them" icon="Plus" onPress={() => router.push({ pathname: "/new-ticket", params: { client: client.id } })} />
      </ScrollView>
    </View>
  );
}
