import { goBack } from "@/lib/nav";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClientMark } from "@/components/client-picker";
import { Icon, ScreenHeader, T } from "@/components/ui";
import { CLIENT_STATUS, loadClients, primaryContact, type Client } from "@/lib/clients";
import { loadTickets } from "@/lib/data";
import { useAuth } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { color, font } from "@/lib/theme";
import { isOpen } from "@/lib/tickets";
import { glassBackdrop, frostedPaper } from "@/components/glass";

/** Every client in the workspace: search by name, contact, site or suburb; busiest first. */
export default function ClientsScreen() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const [clients, setClients] = useState<Client[]>([]);
  const [open, setOpen] = useState<Map<string, number>>(new Map());
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!orgId) return;
    let live = true;
    const reload = () =>
      Promise.all([loadClients(orgId), loadTickets(orgId)]).then(([c, t]) => {
        if (!live) return;
        const m = new Map<string, number>();
        for (const x of t) if (isOpen(x) && x.clientId) m.set(x.clientId, (m.get(x.clientId) ?? 0) + 1);
        setClients(c);
        setOpen(m);
      });
    void reload();
    const ch = supabase
      .channel(`clients:${orgId}:${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "clients", filter: `org_id=eq.${orgId}` }, () => void reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "client_sites", filter: `org_id=eq.${orgId}` }, () => void reload())
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [orgId]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = clients
    .filter((c) => words.every((w) => [c.name, c.industry, ...c.contacts.map((k) => k.name), ...c.sites.flatMap((s) => [s.name, s.suburb])].join(" ").toLowerCase().includes(w)))
    .sort((a, b) => (open.get(b.id) ?? 0) - (open.get(a.id) ?? 0) || a.name.localeCompare(b.name));

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Records" title="Clients" onBack={() => goBack()} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, ...frostedPaper, paddingHorizontal: 12, borderRadius: 12 }}>
          <Icon name="Search" size={17} color={color.ink3} />
          <TextInput value={q} onChangeText={setQ} placeholder="Name, contact, site or suburb" placeholderTextColor="#9aa39f" style={{ flex: 1, minHeight: 48, fontFamily: font.ui, fontSize: 16, color: color.ink }} />
        </View>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + insets.bottom, gap: 6 }}
        ListEmptyComponent={<T style={{ padding: 8 }}>{clients.length ? "No clients match." : "No clients yet. They're added when someone logs a call, or on the console."}</T>}
        renderItem={({ item: c, index }) => {
          const n = open.get(c.id) ?? 0;
          return (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).duration(260)}>
              <Pressable onPress={() => router.push({ pathname: "/client/[id]", params: { id: c.id } })} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, ...frostedPaper, backgroundColor: pressed ? "rgba(255,253,249,0.96)" : frostedPaper.backgroundColor, borderWidth: 1, borderRadius: 12 })}>
                <ClientMark id={c.id} name={c.name} size={42} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 15.5, lineHeight: 20, color: color.ink }}>
                    {c.name}
                  </Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.ink3 }}>
                    {[c.status !== "active" ? CLIENT_STATUS[c.status].label : null, c.industry, primaryContact(c)?.name, `${c.sites.length} site${c.sites.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Text style={{ fontFamily: n ? font.monoMedium : font.mono, fontSize: 11.5, color: n ? color.ink : color.ink3 }}>{n ? `${n} open` : "clear"}</Text>
              </Pressable>
            </Animated.View>
          );
        }}
      />
    </View>
  );
}
