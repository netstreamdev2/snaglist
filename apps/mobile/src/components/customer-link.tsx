import { useEffect, useState } from "react";
import { Alert, Pressable, Share, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { postApi } from "@/lib/api";
import * as Haptics from "@/lib/haptics";
import { supabase } from "@/lib/supabase";
import { code, type Ticket } from "@/lib/tickets";
import { color, font } from "@/lib/theme";
import { Icon } from "./ui";
import { frostedPaper } from "@/components/glass";

/*
 * The customer's private link, from the phone: share it through the share
 * sheet (WhatsApp, SMS, email…), see whether they've opened it, stop it, and
 * the thread with the customer (they see these messages; internal updates
 * stay internal). The database decides who may (the ticket's people,
 * whoever logged it, an admin); `canShare` only hides buttons that wouldn't work.
 */

type LinkRow = { id: string; hint: string; opened_count: number; last_opened_at: string | null };
type Message = { id: string; from_customer: boolean; name: string; body: string; at: string };

const AMBER = "#b8873a";
const hhmm = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function CustomerLink({ ticket, orgId, canShare, refreshKey, contactName }: { ticket: Ticket; orgId: string; canShare: boolean; refreshKey: string; contactName?: string }) {
  const [state, setState] = useState<{ id: string; link: LinkRow | null; messages: Message[] } | null>(null);
  const [bump, setBump] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([
      supabase.from("ticket_links").select("id, hint, opened_count, last_opened_at").eq("ticket_id", ticket.id).is("revoked_at", null).maybeSingle(),
      supabase.from("ticket_messages").select("id, from_customer, name, body, at").eq("ticket_id", ticket.id).order("at"),
    ]).then(([l, m]) => live && setState({ id: ticket.id, link: (l.data as LinkRow | null) ?? null, messages: (m.data ?? []) as Message[] }));
    return () => {
      live = false;
    };
  }, [ticket.id, refreshKey, bump]);

  const mine = state?.id === ticket.id ? state : null;
  const link = mine?.link ?? null;
  const messages = mine?.messages ?? [];
  if (!canShare && !link && messages.length === 0) return null;

  const share = async () => {
    setBusy(true);
    setErr(null);
    const r = await postApi<{ ok: boolean; url?: string; error?: string }>("/api/tickets/link", { ticket: ticket.id }, { ok: false, error: "Couldn't reach Snaglist." });
    setBusy(false);
    if (!r.ok || !r.url) return setErr(r.error ?? "Couldn't make a link.");
    setBump((b) => b + 1);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const first = contactName?.split(" ")[0];
    await Share.share({ message: `Hi${first ? ` ${first}` : ""}, you can follow ${code(ticket.number)} "${ticket.title}" and message us here: ${r.url}` });
  };
  const stop = () =>
    Alert.alert("Stop the customer link?", "Their page will say the link has ended. You can send a new one any time.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Stop link",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase.rpc("revoke_ticket_link", { _ticket: ticket.id });
          if (error) setErr("Couldn't stop the link.");
          setBump((b) => b + 1);
        },
      },
    ]);
  const send = async () => {
    const body = reply.trim();
    if (!body) return;
    setBusy(true);
    setErr(null);
    // The database signs it with your first name.
    const { error } = await supabase.from("ticket_messages").insert({ org_id: orgId, ticket_id: ticket.id, name: "-", body });
    setBusy(false);
    if (error) return setErr("Couldn't send it.");
    setReply("");
    void Haptics.selectionAsync();
    setBump((b) => b + 1);
  };

  return (
    <Animated.View entering={FadeInDown.duration(300)} style={{ borderWidth: 1, ...frostedPaper, borderRadius: 16, overflow: "hidden" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.sand200 }}>
        <Icon name="Link" size={18} color={link ? color.forest700 : color.ink3} />
        <Text style={{ flex: 1, fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.ink3 }}>CUSTOMER LINK</Text>
        {link && <Text style={{ fontFamily: font.uiBold, fontSize: 10, letterSpacing: 0.8, color: color.paper, backgroundColor: color.forest700, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7 }}>LIVE</Text>}
      </View>
      <View style={{ padding: 14, gap: 10 }}>
        <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink2 }}>
          {link
            ? `Link ending …${link.hint} · ${link.opened_count ? `opened ${link.opened_count}×, last ${hhmm(link.last_opened_at!)}` : "not opened yet"}`
            : `Give ${contactName ?? "the customer"} a private page for this ticket: progress, the resolution and sign-off, and messages with you. Nothing else in Snaglist.`}
        </Text>
        {canShare && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={() => void share()} disabled={busy} style={({ pressed }) => ({ flex: 1, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: link ? color.paper : color.forest700, borderWidth: link ? 1 : 0, borderColor: color.sand300, opacity: busy ? 0.5 : pressed ? 0.85 : 1, borderRadius: 12, overflow: "hidden" })}>
              <Icon name="Link" size={17} color={link ? color.ink : color.paper} />
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: link ? color.ink : color.paper }}>{link ? "Send a new link" : "Share with the customer"}</Text>
            </Pressable>
            {link && (
              <Pressable onPress={stop} hitSlop={6} style={{ height: 44, paddingHorizontal: 12, justifyContent: "center" }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.breach }}>Stop</Text>
              </Pressable>
            )}
          </View>
        )}

        {(messages.length > 0 || link) && (
          <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: color.sand200, paddingTop: 10 }}>
            <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: color.ink3 }}>WITH THE CUSTOMER · THEY SEE THIS</Text>
            {messages.map((m) => (
              <View key={m.id} style={m.from_customer ? { borderLeftWidth: 3, borderLeftColor: AMBER, backgroundColor: "#fbf3e6", padding: 10, borderRadius: 12 } : { borderWidth: 1, borderColor: color.sand200, backgroundColor: color.sand50, padding: 10, borderRadius: 12 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 12.5, color: color.ink }}>{m.from_customer ? `${m.name} · customer` : m.name}</Text>
                  <Text style={{ fontFamily: font.mono, fontSize: 10, color: color.ink3 }}>{hhmm(m.at)}</Text>
                </View>
                <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: color.ink, marginTop: 3 }}>{m.body}</Text>
              </View>
            ))}
            {canShare && link && (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput value={reply} onChangeText={setReply} placeholder="Write to the customer…" placeholderTextColor="#9aa39f" multiline maxLength={2000} style={{ flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderColor: color.sand300, backgroundColor: "rgba(255,253,249,0.86)", paddingHorizontal: 10, paddingVertical: 10, fontFamily: font.ui, fontSize: 14.5, color: color.ink, borderRadius: 12 }} />
                <Pressable onPress={() => void send()} disabled={busy || !reply.trim()} accessibilityLabel="Send to the customer" style={{ width: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: AMBER, opacity: busy || !reply.trim() ? 0.4 : 1 }}>
                  <Icon name="Send" size={18} color={color.paper} />
                </Pressable>
              </View>
            )}
          </View>
        )}
        {err && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{err}</Text>}
      </View>
    </Animated.View>
  );
}
