import * as Haptics from "@/lib/haptics";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, T } from "@/components/ui";
import { monogramOf, NO_WHERE, primaryContact, type Client, type Where } from "@/lib/clients";
import { kitFor } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import { frostedPaper, glassBackdrop } from "@/components/glass";

/*
 * Who the call is for, on the phone: a client from the list (search, or
 * add a new name), then one of their sites and who called (or new ones).
 * The same choices as the console's picker; new records are made when the
 * ticket is logged.
 */

export function ClientMark({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
  const kit = kitFor(id);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, overflow: "hidden", backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: font.displayMedium, fontSize: Math.round(size * 0.38), color: kit.fg }}>{monogramOf(name)}</Text>
    </View>
  );
}

function Chip({ on, title, sub, onPress }: { on: boolean; title: string; sub?: string | null; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({ width: "48.9%", minHeight: 52, paddingHorizontal: 10, paddingVertical: 8, justifyContent: "center", borderWidth: on ? 2 : 1, borderColor: on ? color.forest700 : color.sand300, backgroundColor: on ? color.forest50 : color.paper, opacity: pressed ? 0.85 : 1, borderRadius: 16 })}
    >
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.ink }}>
        {title}
      </Text>
      {sub ? (
        <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

function SmallInput(p: React.ComponentProps<typeof TextInput> & { active?: boolean }) {
  return (
    <TextInput
      {...p}
      placeholderTextColor="#9aa39f"
      style={[{ minHeight: 48, borderWidth: 1, borderStyle: p.active ? "solid" : "dashed", borderColor: p.active ? color.forest700 : color.sand400, backgroundColor: color.paper, paddingHorizontal: 12, fontFamily: font.ui, fontSize: 15, color: color.ink, borderRadius: 12 }, p.style]}
    />
  );
}

export function ClientPicker({ clients, value, onChange, onFocusInput, isAdmin }: { isAdmin: boolean; clients: Client[]; value: Where; onChange: (w: Where) => void; onFocusInput?: () => void }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const client = clients.find((c) => c.id === value.clientId);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = clients.filter((c) => words.every((w) => [c.name, c.industry, ...c.contacts.map((k) => k.name), ...c.sites.map((s) => s.name)].join(" ").toLowerCase().includes(w)));
  const exact = clients.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const set = (patch: Partial<Where>) => onChange({ ...value, ...patch });
  const choose = (c: Client) => {
    void Haptics.selectionAsync();
    onChange({ ...NO_WHERE, clientId: c.id, siteId: c.sites.length === 1 ? c.sites[0]!.id : null, contactId: primaryContact(c)?.id ?? null });
    setOpen(false);
    setQ("");
  };

  const sheet = (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
      <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: "rgba(10,33,28,0.45)" }}>
        <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior="padding">
          <Animated.View entering={SlideInDown.duration(280)} style={{ maxHeight: "86%", ...glassBackdrop, paddingBottom: insets.bottom + 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
            <View style={{ padding: 16, gap: 10 }}>
              <T v="label">Which client?</T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, paddingHorizontal: 12, borderRadius: 12 }}>
                <Icon name="Search" size={17} color={color.ink3} />
                <TextInput autoFocus value={q} onChangeText={setQ} placeholder="Name, contact or site" placeholderTextColor="#9aa39f" maxLength={120} style={{ flex: 1, minHeight: 48, fontFamily: font.ui, fontSize: 16, color: color.ink }} />
              </View>
            </View>
            <FlatList
              data={hits}
              keyExtractor={(c) => c.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 6 }}
              ListFooterComponent={
                q.trim().length >= 2 && !exact ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onChange({ ...NO_WHERE, newClient: q.trim().slice(0, 120) });
                      setOpen(false);
                      setQ("");
                    }}
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, marginTop: 6, borderWidth: 1, borderStyle: "dashed", borderColor: color.forest700, backgroundColor: pressed ? color.forest50 : color.paper, borderRadius: 12 })}
                  >
                    <Icon name="Plus" size={18} color={color.forest700} />
                    <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 14.5, color: color.ink }}>
                      {isAdmin ? "Add " : "Use "}
                      <Text style={{ fontFamily: font.uiSemibold }}>&ldquo;{q.trim()}&rdquo;</Text>
                      {isAdmin ? " as a new client" : ", not on the client list"}
                    </Text>
                  </Pressable>
                ) : undefined
              }
              renderItem={({ item: c, index }) => (
                <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 30).duration(220)}>
                  <Pressable onPress={() => choose(c)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, ...frostedPaper, backgroundColor: pressed ? "rgba(255,253,249,0.96)" : frostedPaper.backgroundColor, borderWidth: 1, borderRadius: 12 })}>
                    <ClientMark id={c.id} name={c.name} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, color: color.ink }}>
                        {c.name}
                      </Text>
                      <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
                        {[c.industry, primaryContact(c)?.name, `${c.sites.length} site${c.sites.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                  </Pressable>
                </Animated.View>
              )}
            />
          </Animated.View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );

  if (!client && !value.newClient) {
    return (
      <>
        <Pressable onPress={() => setOpen(true)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 12, borderWidth: 1, ...frostedPaper, backgroundColor: pressed ? "rgba(255,253,249,0.96)" : frostedPaper.backgroundColor, borderRadius: 16 })}>
          <Icon name="Building" size={18} color={color.ink3} />
          <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 16, color: "#9aa39f" }}>Which client?</Text>
          <Icon name="ChevronRight" size={18} color={color.ink3} />
        </Pressable>
        {sheet}
      </>
    );
  }

  const name = client?.name ?? value.newClient;
  const site = client?.sites.find((s) => s.id === value.siteId);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, borderRadius: 12 }}>
        <ClientMark id={client?.id ?? name} name={name} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 15.5, color: color.ink }}>
            {name}
          </Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>
            {client ? [client.industry, client.phone].filter(Boolean).join(" · ") || "On the list" : isAdmin ? "New client: added with the ticket" : "Not on the list: only the name goes on the ticket"}
          </Text>
        </View>
        <Pressable onPress={() => (onChange(NO_WHERE), setOpen(true))} hitSlop={6} style={{ paddingHorizontal: 10, height: 34, justifyContent: "center", borderWidth: 1, borderColor: color.sand300, borderRadius: 12 }}>
          <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.ink2 }}>Change</Text>
        </Pressable>
      </View>

      <View style={{ gap: 6 }}>
        <T v="label">Site</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {client?.sites.map((s) => <Chip key={s.id} on={value.siteId === s.id} title={s.name} sub={s.suburb} onPress={() => set({ siteId: value.siteId === s.id ? null : s.id, newSite: "", assetId: null })} />)}
        </View>
        <SmallInput value={value.newSite} active={Boolean(value.newSite)} onChangeText={(v) => set({ newSite: v, siteId: null, assetId: null })} placeholder={client?.sites.length ? "Another site…" : "Site name (optional)"} maxLength={120} onFocus={onFocusInput} />
        {site?.access ? (
          <Animated.View entering={FadeIn} style={{ borderLeftWidth: 2, borderLeftColor: color.sand400, backgroundColor: color.sand50, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12 }}>
            <Text style={{ fontFamily: font.ui, fontSize: 13, color: color.ink2 }}>Getting in: {site.access}</Text>
          </Animated.View>
        ) : null}
      </View>

      {site && site.assets.length > 0 && (
        <Animated.View entering={FadeIn} style={{ gap: 6 }}>
          <T v="label">Which equipment? · optional</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {site.assets.map((a) => (
              <Chip key={a.id} on={value.assetId === a.id} title={a.name} sub={a.serial ? "S/N " + a.serial : a.makeModel} onPress={() => set({ assetId: value.assetId === a.id ? null : a.id })} />
            ))}
          </View>
        </Animated.View>
      )}

      <View style={{ gap: 6 }}>
        <T v="label">Who called</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {client?.contacts.map((k) => <Chip key={k.id} on={value.contactId === k.id} title={k.name} sub={[k.role, k.phone].filter(Boolean).join(" · ")} onPress={() => set({ contactId: value.contactId === k.id ? null : k.id, newContact: "", newContactPhone: "" })} />)}
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <SmallInput style={{ flex: 1.4 }} value={value.newContact} active={Boolean(value.newContact)} onChangeText={(v) => set({ newContact: v, contactId: null })} placeholder={client?.contacts.length ? "Someone else…" : "Their name (optional)"} maxLength={120} onFocus={onFocusInput} />
          <SmallInput style={{ flex: 1, fontFamily: font.mono, fontSize: 13 }} value={value.newContactPhone} active={Boolean(value.newContact)} editable={Boolean(value.newContact)} onChangeText={(v) => set({ newContactPhone: v })} placeholder="Phone" keyboardType="phone-pad" maxLength={40} onFocus={onFocusInput} />
        </View>
      </View>
      {sheet}
    </View>
  );
}
