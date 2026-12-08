import { useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Icon } from "@/components/ui";
import { HEALTH, monogramOf, NO_WHERE, primaryContact, type Client, type Where } from "@/lib/clients";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import { Choice, GroupLabel, paper, StepHeading, tint, type ViewInstance } from "./kit";

/*
 * Step 3, who it's for: the client (picked for you when the notes named them),
 * then the site, the equipment and who called. New names are fine: an
 * admin's become records when the ticket is logged; anyone else's stay on
 * the ticket as text and link when an admin adds that client.
 */

export function ClientMono({ id, name, size = 40 }: { id: string | null; name: string; size?: number }) {
  const kit = id ? kitFor(id) : { bg: color.sand400, fg: color.ink, away: color.sand300 };
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, overflow: "hidden", backgroundColor: kit.bg, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", top: -size * 0.35, right: -size * 0.45, width: size, height: size * 0.7, backgroundColor: kit.away, transform: [{ rotate: "-18deg" }] }} />
      <Text style={{ fontFamily: font.displayMedium, fontSize: Math.round(size * 0.38), color: kit.fg }}>{monogramOf(name) || "?"}</Text>
    </View>
  );
}

export function WhereStep({
  hue,
  isAdmin,
  clients,
  recent,
  value,
  onChange,
  spotted,
}: {
  hue: string;
  isAdmin: boolean;
  clients: Client[];
  recent: string[];
  value: Where;
  onChange: (w: Where, from: ViewInstance | null) => void;
  spotted: { why: string; onNotThem: () => void } | null;
}) {
  const [q, setQ] = useState("");
  const client = clients.find((c) => c.id === value.clientId) ?? null;
  const name = client?.name ?? value.newClient;
  const set = (patch: Partial<Where>) => onChange({ ...value, ...patch }, null);

  if (!client && !value.newClient) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const order = [...recent.map((id) => clients.find((c) => c.id === id)).filter((c): c is Client => Boolean(c)), ...[...clients].sort((a, b) => a.name.localeCompare(b.name)).filter((c) => !recent.includes(c.id))];
    const hits = order.filter((c) => words.every((w) => [c.name, c.industry, ...c.contacts.map((k) => k.name), ...c.sites.map((s) => s.name)].join(" ").toLowerCase().includes(w)));
    const exact = clients.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
    return (
      <View style={{ gap: 14 }}>
        <StepHeading n={3} title="Who's it for?" sub="Pick the client. If the notes named them, they're picked already." />
        <View style={[paper, { padding: 12, gap: 10 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: 16, backgroundColor: color.sand100, borderWidth: 1, borderColor: color.sand300 }}>
            <Icon name="Search" size={18} color={color.ink3} />
            <TextInput value={q} onChangeText={setQ} placeholder="Client, contact or site" placeholderTextColor="#9aa39f" maxLength={120} style={{ flex: 1, minHeight: 50, fontFamily: font.ui, fontSize: 16, color: color.ink }} />
          </View>
          {!q && recent.length > 0 && <GroupLabel>Lately</GroupLabel>}
          <View style={{ gap: 6 }}>
            {hits.map((c) => (
              <ClientRow key={c.id} c={c} hue={hue} onPick={(v) => onChange({ ...NO_WHERE, clientId: c.id, siteId: c.sites.length === 1 ? c.sites[0]!.id : null, contactId: primaryContact(c)?.id ?? null }, v)} />
            ))}
            {hits.length === 0 && !q.trim() && <Text style={{ fontFamily: font.ui, fontSize: 14, color: color.ink3, padding: 6 }}>No clients on the list yet. Type a name to use it.</Text>}
            {q.trim().length >= 2 && !exact && (
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  onChange({ ...NO_WHERE, newClient: q.trim().slice(0, 120) }, null);
                }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: hue, backgroundColor: pressed ? tint(hue, 0.08) : "transparent" })}
              >
                <Icon name="Plus" size={18} color={hue} />
                <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 14.5, lineHeight: 20, color: color.ink }}>
                  {isAdmin ? "Add " : "Use "}
                  <Text style={{ fontFamily: font.uiSemibold }}>{`“${q.trim()}”`}</Text>
                  {isAdmin ? " as a new client" : ", not on the client list"}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    );
  }

  const site = client?.sites.find((s) => s.id === value.siteId) ?? null;
  return (
    <View style={{ gap: 14 }}>
      <StepHeading n={3} title="Who's it for?" sub={client ? "Now the site, the equipment and who called." : "A name not on the list. Add where and who if you know."} />

      <View style={{ borderRadius: 26, borderWidth: 2, borderColor: client ? kitFor(client.id).bg : hue, padding: 3 }}>
        <View style={[paper, { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }]}>
          <ClientMono id={client?.id ?? null} name={name} size={46} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: font.display, fontSize: 21, lineHeight: 26, color: color.ink }}>{name}</Text>
            <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.ink3 }}>
              {spotted ? `Spotted from ${spotted.why}` : client ? [client.industry, client.terms ? "On contract" : null, client.phone].filter(Boolean).join(" · ") || "On the list" : isAdmin ? "New client: added with the ticket" : "Not on the list: the name goes on the ticket"}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              if (spotted) spotted.onNotThem();
              else onChange(NO_WHERE, null);
            }}
            accessibilityRole="button"
            hitSlop={6}
            style={{ paddingHorizontal: 12, height: 38, borderRadius: 12, justifyContent: "center", backgroundColor: color.sand200 }}
          >
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.ink2 }}>{spotted ? "Not them" : "Change"}</Text>
          </Pressable>
        </View>
      </View>

      <View style={[paper, { padding: 14, gap: 14 }]}>
        <View style={{ gap: 8 }}>
          <GroupLabel>Site</GroupLabel>
          {client && client.sites.length > 0 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {client.sites.map((s) => (
                <Choice key={s.id} compact label={s.name} hint={s.suburb ?? undefined} on={value.siteId === s.id} hue={hue} onPress={() => set({ siteId: value.siteId === s.id ? null : s.id, newSite: "", assetId: null })} />
              ))}
            </View>
          )}
          <Field value={value.newSite} on={Boolean(value.newSite)} hue={hue} onChange={(v) => set({ newSite: v, siteId: null, assetId: null })} placeholder={client?.sites.length ? "Another site…" : "Site name (optional)"} />
          {site?.access ? (
            <Animated.View entering={FadeIn} style={{ flexDirection: "row", gap: 8, padding: 10, borderRadius: 12, backgroundColor: color.sand100 }}>
              <Icon name="Key" size={15} color={color.sand700} />
              <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink2 }}>{`Getting in: ${site.access}`}</Text>
            </Animated.View>
          ) : null}
        </View>

        {site && site.assets.length > 0 && (
          <Animated.View entering={FadeIn} style={{ gap: 8 }}>
            <GroupLabel>Which equipment? · optional</GroupLabel>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {site.assets.map((a) => (
                <Choice key={a.id} compact label={a.name} hint={a.health !== "ok" ? HEALTH[a.health].label : (a.makeModel ?? undefined)} on={value.assetId === a.id} hue={a.health === "fault" ? color.breach : a.health === "watch" ? color.risk : hue} onPress={() => set({ assetId: value.assetId === a.id ? null : a.id })} />
              ))}
            </View>
          </Animated.View>
        )}

        <View style={{ gap: 8 }}>
          <GroupLabel>Who called</GroupLabel>
          {client && client.contacts.length > 0 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {client.contacts.map((k) => (
                <Choice key={k.id} compact label={k.name} hint={k.role ?? undefined} on={value.contactId === k.id} hue={hue} onPress={() => set({ contactId: value.contactId === k.id ? null : k.id, newContact: "", newContactPhone: "" })} />
              ))}
            </View>
          )}
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Field style={{ flex: 1.4 }} value={value.newContact} on={Boolean(value.newContact)} hue={hue} onChange={(v) => set({ newContact: v, contactId: null })} placeholder={client?.contacts.length ? "Someone else…" : "Their name (optional)"} />
            <Field style={{ flex: 1 }} mono value={value.newContactPhone} on={Boolean(value.newContact)} hue={hue} editable={Boolean(value.newContact)} onChange={(v) => set({ newContactPhone: v })} placeholder="Phone" phone />
          </View>
        </View>
      </View>
    </View>
  );
}

function ClientRow({ c, hue, onPick }: { c: Client; hue: string; onPick: (v: ViewInstance | null) => void }) {
  const ref = useRef<ViewInstance>(null);
  return (
    <View>
      <Pressable
        ref={ref}
        onPress={() => {
          void Haptics.selectionAsync();
          onPick(ref.current);
        }}
        accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 16, backgroundColor: pressed ? tint(hue, 0.08) : "rgba(255,255,255,0.7)", borderWidth: 1, borderColor: "rgba(16,36,31,0.08)" })}
      >
        <ClientMono id={c.id} name={c.name} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, lineHeight: 20, color: color.ink }}>{c.name}</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3 }}>{[c.industry, primaryContact(c)?.name, `${c.sites.length} site${c.sites.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</Text>
        </View>
        <Icon name="ChevronRight" size={16} color={color.ink3} />
      </Pressable>
    </View>
  );
}

function Field({ value, on, hue, onChange, placeholder, style, mono, phone, editable = true }: { value: string; on: boolean; hue: string; onChange: (v: string) => void; placeholder: string; style?: object; mono?: boolean; phone?: boolean; editable?: boolean }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor="#9aa39f"
      editable={editable}
      maxLength={phone ? 40 : 120}
      keyboardType={phone ? "phone-pad" : "default"}
      style={[{ minHeight: 46, borderRadius: 13, paddingHorizontal: 12, borderWidth: 1, borderStyle: on ? "solid" : "dashed", borderColor: on ? hue : color.sand400, backgroundColor: editable ? color.paper : color.sand100, fontFamily: mono ? font.mono : font.ui, fontSize: mono ? 13 : 15, color: color.ink }, style]}
    />
  );
}
