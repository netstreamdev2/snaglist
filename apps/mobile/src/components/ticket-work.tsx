import * as Haptics from "@/lib/haptics";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { router } from "expo-router";
import { Thermo } from "@/components/tickets";
import { Button, Icon, T, type IconName } from "@/components/ui";
import { fmt, moveTicket, postTicketUpdate, type Person } from "@/lib/data";
import { color, font } from "@/lib/theme";
import { duration, FLOW, PRIORITY, sla, SLA_COLOR, STATUS, type Status, type Ticket } from "@/lib/tickets";
import { frostedPaper } from "@/components/glass";

/*
 * Working a ticket on the phone: the SLA clock, moving it on with the
 * details each move needs (who you're waiting on and their reference, how
 * it was resolved, why it's being reopened), and written updates. The same
 * rules as the console; the database (move_ticket, add_ticket_update)
 * decides who may.
 */

const INFO: Record<Status, { hint: string; icon: IconName }> = {
  new: { hint: "Logged, not started", icon: "Ticket" },
  in_progress: { hint: "Someone's on it", icon: "Timer" },
  en_route: { hint: "Driving to site", icon: "Navigate" },
  on_site: { hint: "At the client's site", icon: "Pin" },
  waiting_client: { hint: "Clock keeps running", icon: "Headset" },
  third_party: { hint: "Clock pauses", icon: "Building" },
  done: { hint: "Needs a resolution", icon: "Check" },
};
const THIRD_PARTIES = ["Telkom", "Openserve", "Vodacom", "MTN", "Liquid", "Vumatel", "Supplier"];

/** "1h 12m", "3d 4h", "8m". */
export function span(min: number) {
  const m = Math.max(0, Math.round(Math.abs(min)));
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim();
  return `${m}m`;
}

const hms = (ms: number) => {
  const s = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400);
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${pad(h)}:${pad(m)}:${pad(s % 60)}` : `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
};

function Facts({ items, dark }: { items: [string, string][]; dark?: boolean }) {
  return (
    <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: dark ? "rgba(236,228,211,0.12)" : color.sand300 }}>
      {items.map(([k, v], i) => (
        <View key={k} style={{ flex: 1, paddingVertical: 9, paddingHorizontal: 12, borderLeftWidth: i ? 1 : 0, borderLeftColor: dark ? "rgba(236,228,211,0.12)" : color.sand300 }}>
          <Text style={{ fontFamily: font.mono, fontSize: 8.5, letterSpacing: 0.8, textTransform: "uppercase", color: dark ? color.onDark3 : color.ink3 }}>{k}</Text>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 11.5, marginTop: 2, color: dark ? color.paper : color.ink }}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The SLA clock: time left (or over) to the second, when it's due, a meter
 * of the whole window with the last quarter marked, and the facts behind
 * it (the window, every pause, reopens). Closed: met or missed, by how
 * much, and how long it took.
 */
export function SlaClock({ ticket, now }: { ticket: Ticket; now: number }) {
  const s = sla(ticket, now);
  const c = SLA_COLOR[s.state];
  const used = 1 - s.fraction;
  const meter = useAnimatedStyle(() => ({ transform: [{ scaleX: withTiming(s.state === "breached" ? 1 : used, { duration: 700 }) }] }));
  const windowMin = Math.round((new Date(ticket.slaDueAt).getTime() - new Date(ticket.createdAt).getTime()) / 60000 - ticket.pausedTotalMin);
  const pausedNow = ticket.slaPausedAt ? (now - new Date(ticket.slaPausedAt).getTime()) / 60000 : 0;
  const paused = ticket.pausedTotalMin + pausedNow;
  const facts: [string, string][] = [
    ["Window", duration(Math.max(1, windowMin))],
    ["Paused", paused >= 1 ? span(paused) : "Never"],
    ["Reopened", ticket.reopenCount ? (ticket.reopenCount === 1 ? "Once" : `${ticket.reopenCount}×`) : "No"],
  ];

  if (s.state === "met" || s.state === "missed") {
    const met = s.state === "met";
    const closed = ticket.closedAt ? new Date(ticket.closedAt).getTime() : now;
    const margin = Math.round((new Date(ticket.slaDueAt).getTime() - closed) / 60000);
    const took = (closed - new Date(ticket.createdAt).getTime()) / 60000 - ticket.pausedTotalMin;
    return (
      <View style={{ backgroundColor: met ? color.forest50 : "#fbe9e6", borderWidth: 1, borderColor: met ? color.forest200 : "#efc2bb", borderRadius: 16, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}>
          <View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: met ? color.forest700 : color.breach, borderRadius: 13 }}>
            <Icon name={met ? "Check" : "Alert"} size={20} color={color.paper} strokeWidth={2} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, textTransform: "uppercase", color: met ? color.forest700 : color.breach }}>SLA {met ? "met" : "missed"}</Text>
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 17, color: color.ink, marginTop: 2 }}>{met ? `${span(margin)} to spare` : `${span(margin)} over`}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <T v="label">Took</T>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 13, color: color.ink }}>{span(took)}</Text>
          </View>
        </View>
        <Facts items={facts} />
      </View>
    );
  }

  const dueMs = new Date(ticket.slaDueAt).getTime() + pausedNow * 60000;
  const label = s.state === "breached" ? "Breached" : s.state === "risk" ? "At risk" : s.state === "paused" ? "Paused" : "On track";
  return (
    <View style={{ backgroundColor: color.forest950, borderRadius: 20, overflow: "hidden" }}>
      <View style={{ padding: 16, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, color: s.state === "ok" ? color.onDark3 : c === color.ink3 ? "#aab4e6" : c, textTransform: "uppercase" }}>SLA · {label}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: font.monoMedium, fontSize: 30, color: s.state === "breached" ? "#ff8a80" : color.paper, marginTop: 4, fontVariant: ["tabular-nums"] }}>
              {hms(s.msLeft)}
            </Text>
            <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.onDark2, marginTop: 2 }}>{s.state === "paused" ? "left · standing still while a third party works on it" : s.state === "breached" ? "over the SLA" : "left on the SLA"}</Text>
          </View>
          <View style={{ alignItems: "flex-end", gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Thermo priority={ticket.priority} size={13} track="rgba(236,228,211,0.45)" />
              <Text style={{ fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase", color: PRIORITY[ticket.priority].tone }}>{PRIORITY[ticket.priority].label}</Text>
            </View>
            <Text style={{ fontFamily: font.mono, fontSize: 9, letterSpacing: 0.8, color: color.onDark3, textTransform: "uppercase" }}>{s.state === "breached" ? "Was due" : "Due"}</Text>
            <Text style={{ fontFamily: font.monoMedium, fontSize: 12, color: color.paper }}>{fmt(new Date(dueMs).toISOString())}</Text>
          </View>
        </View>
        {/* The window; the last quarter (hatched) is the risk zone. */}
        <View style={{ height: 8, backgroundColor: "rgba(236,228,211,0.12)", borderRadius: 4 }}>
          <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: "25%", backgroundColor: "rgba(180,83,9,0.28)" }} />
          <Animated.View style={[{ height: 8, width: "100%", backgroundColor: c === color.ink3 ? "#7383c7" : c, transformOrigin: "left", borderRadius: 4 }, meter]} />
        </View>
      </View>
      <Facts dark items={facts} />
    </View>
  );
}

function Input(p: React.ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      {...p}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      placeholderTextColor="#9aa39f"
      style={{ minHeight: p.multiline ? 84 : 48, borderWidth: 1, borderColor: focus ? color.forest700 : color.sand300, backgroundColor: color.paper, paddingHorizontal: 12, paddingVertical: 11, fontFamily: font.ui, fontSize: 15.5, color: color.ink, textAlignVertical: p.multiline ? "top" : "center", borderRadius: 12 }}
    />
  );
}

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Animated.View entering={FadeIn} style={{ borderLeftWidth: 2, borderLeftColor: color.breach, backgroundColor: "#fbe9e6", padding: 10, borderRadius: 12 }}>
      <Text style={{ fontFamily: font.uiMedium, color: color.breach }}>{text}</Text>
    </Animated.View>
  );
}

/**
 * Move it on: every status the desk uses as a square tile, the current one
 * stamped with how long it has been there. Tap another and the details it
 * needs open underneath. Closed tickets show the resolution and reopen with
 * a reason.
 */
export function MovePanel({ ticket, canMove, now, sinceMs, people, onMoved }: { ticket: Ticket; canMove: boolean; now: number; sinceMs?: number; people: Map<string, Person>; onMoved: () => void }) {
  const current = ticket.status;
  const [pick, setPick] = useState<Status | null>(null);
  const [reopening, setReopening] = useState(false);
  const [reopenTo, setReopenTo] = useState<Status>(ticket.desk === "field" ? "new" : "in_progress");
  const [note, setNote] = useState("");
  const [on, setOn] = useState("");
  const [ref, setRef] = useState("");
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async (status: Status) => {
    setBusy(true);
    setError(null);
    const err = await moveTicket(ticket.id, status, { note, waitingOn: on, waitingRef: ref, resolution });
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    setPick(null);
    setReopening(false);
    setNote("");
    setOn("");
    setRef("");
    setResolution("");
    onMoved();
  };
  const choose = (s: Status) => {
    void Haptics.selectionAsync();
    setError(null);
    if (s === pick) return setPick(null);
    setPick(s);
    setOn(s === current ? (ticket.waitingOn ?? "") : s === "waiting_client" ? (ticket.client ?? "") : "");
    setRef(s === current ? (ticket.waitingRef ?? "") : "");
  };

  if (current === "done") {
    const closer = ticket.closedBy ? people.get(ticket.closedBy)?.name : undefined;
    return (
      <View style={{ gap: 8 }}>
        <T v="label">Resolution</T>
        <View style={{ ...frostedPaper, borderWidth: 1, borderRadius: 16, overflow: "hidden" }}>
          <View style={{ flexDirection: "row", gap: 12, padding: 14 }}>
            <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 12 }}>
              <Icon name="Check" size={18} color={color.paper} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <T v="strong">
                Closed{closer ? ` by ${closer}` : ""}
                <Text style={{ fontFamily: font.ui, color: color.ink3 }}>{ticket.closedAt ? ` · ${fmt(ticket.closedAt)}` : ""}</Text>
              </T>
              <T>{ticket.resolution ?? "No resolution was written."}</T>
            </View>
          </View>
          {canMove && !reopening && (
            <View style={{ borderTopWidth: 1, borderTopColor: color.sand300, padding: 10 }}>
              <Button label="Reopen ticket" tone="ghost" onPress={() => setReopening(true)} />
            </View>
          )}
          {reopening && (
            <Animated.View entering={FadeInDown.duration(220)} style={{ borderTopWidth: 1, borderTopColor: color.sand300, backgroundColor: color.sand50, padding: 14, gap: 10, borderRadius: 16 }}>
              <T v="label">Why is it being reopened? · required</T>
              <Input autoFocus multiline value={note} onChangeText={setNote} maxLength={1000} placeholder="The client called back: the link dropped again." />
              <T v="label">Reopen as</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {FLOW[ticket.desk]
                  .filter((s) => s !== "done" && s !== "waiting_client" && s !== "third_party")
                  .map((s) => (
                    <Pressable key={s} onPress={() => setReopenTo(s)} accessibilityRole="radio" accessibilityState={{ selected: reopenTo === s }} style={{ paddingHorizontal: 12, height: 38, justifyContent: "center", borderWidth: 1, borderColor: reopenTo === s ? color.forest700 : color.sand300, backgroundColor: reopenTo === s ? color.forest700 : color.paper, borderRadius: 12 }}>
                      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: reopenTo === s ? color.paper : color.ink }}>{STATUS[s]}</Text>
                    </Pressable>
                  ))}
              </View>
              <T v="small">The SLA picks up where it stopped: the time it spent closed doesn&apos;t count.</T>
              <ErrorLine text={error} />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button style={{ flex: 1 }} label={busy ? "Reopening…" : "Reopen ticket"} icon="ArrowRight" disabled={busy || !note.trim()} onPress={() => void go(reopenTo)} />
                <Button label="Cancel" tone="ghost" onPress={() => setReopening(false)} />
              </View>
            </Animated.View>
          )}
        </View>
      </View>
    );
  }

  const waiting = current === "waiting_client" || current === "third_party";
  const closingMs = new Date(ticket.slaDueAt).getTime() + (ticket.slaPausedAt ? now - new Date(ticket.slaPausedAt).getTime() : 0) - now;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ gap: 2 }}>
        <T v="label">Move it on</T>
        {!canMove && <T v="small">Only whoever logged it, the people on it, or an admin move this ticket.</T>}
      </View>

      {waiting && ticket.waitingSince && (
        <View style={{ flexDirection: "row", gap: 10, padding: 12, borderWidth: 1, borderColor: current === "third_party" ? "#cdd2ec" : color.sand300, backgroundColor: current === "third_party" ? "#f1f2fa" : color.sand50, borderRadius: 12 }}>
          <View style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", backgroundColor: current === "third_party" ? "#5b6db5" : color.sand600, borderRadius: 11 }}>
            <Icon name={current === "third_party" ? "Building" : "Headset"} size={17} color={color.paper} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="strong">
              Waiting on {ticket.waitingOn ?? (current === "third_party" ? "a third party" : "the client")}
              <Text style={{ fontFamily: font.ui, color: color.ink2 }}> for {span((now - new Date(ticket.waitingSince).getTime()) / 60000)}</Text>
            </T>
            <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3, marginTop: 3 }}>
              {ticket.waitingRef ? `Ref ${ticket.waitingRef} · ` : ""}since {fmt(ticket.waitingSince)} · SLA {current === "third_party" ? "paused" : "running"}
            </Text>
          </View>
        </View>
      )}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {FLOW[ticket.desk].map((s, i) => {
          const isNow = s === current;
          const editable = isNow && (s === "waiting_client" || s === "third_party");
          const selected = pick === s;
          const disabled = !canMove || busy || (isNow && !editable);
          return (
            <Animated.View key={s} entering={FadeInDown.delay(i * 35).duration(260)} style={{ width: "48.9%" }}>
              <Pressable
                onPress={() => choose(s)}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityState={{ selected: isNow, disabled }}
                accessibilityLabel={`${STATUS[s]}${isNow ? ", current" : ""}`}
                style={({ pressed }) => ({
                  minHeight: 66,
                  padding: 10,
                  gap: 4,
                  borderRadius: 16,
                  borderWidth: selected ? 2 : 1,
                  borderColor: isNow || selected ? color.forest700 : color.sand300,
                  backgroundColor: isNow ? color.forest50 : color.paper,
                  opacity: !canMove && !isNow ? 0.55 : pressed ? 0.85 : 1,
                })}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                  <Icon name={INFO[s].icon} size={15} color={isNow ? color.forest700 : color.ink2} />
                  <Text style={{ flex: 1, fontFamily: font.uiSemibold, fontSize: 13, lineHeight: 17, color: color.ink }}>{STATUS[s]}</Text>
                </View>
                <Text style={{ fontFamily: isNow ? font.monoMedium : font.ui, fontSize: isNow ? 10 : 11.5, color: isNow ? color.forest700 : color.ink3, textTransform: isNow ? "uppercase" : "none" }}>
                  {isNow ? `Now${sinceMs ? ` · ${span((now - sinceMs) / 60000)}` : ""}${editable ? " · edit" : ""}` : INFO[s].hint}
                </Text>
                {isNow && <View style={{ position: "absolute", top: 10, right: 10, width: 8, height: 8, backgroundColor: color.forest700, borderRadius: 3 }} />}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>

      {pick && (
        <Animated.View key={pick} entering={FadeInDown.duration(240)} style={{ borderWidth: 1, borderColor: color.forest700, backgroundColor: color.paper, padding: 14, gap: 10, borderRadius: 16 }}>
          {(pick === "waiting_client" || pick === "third_party") && (
            <>
              <T v="label">{pick === "third_party" ? "Waiting on who? · required" : "Waiting on"}</T>
              <Input autoFocus value={on} onChangeText={setOn} maxLength={120} placeholder={pick === "third_party" ? "Telkom, a supplier, a vendor…" : (ticket.client ?? "The client")} />
              {pick === "third_party" && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {THIRD_PARTIES.map((x) => (
                    <Pressable key={x} onPress={() => setOn(x)} style={{ paddingHorizontal: 10, height: 32, justifyContent: "center", borderWidth: 1, borderColor: on === x ? color.forest700 : color.sand300, backgroundColor: on === x ? color.forest50 : color.paper, borderRadius: 12 }}>
                      <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: color.ink }}>{x}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <T v="label">Their reference</T>
              <Input value={ref} onChangeText={setRef} maxLength={80} placeholder="INC-4471" autoCapitalize="characters" />
            </>
          )}
          {pick === "done" ? (
            <>
              <T v="label">How was it resolved? · required</T>
              <Input autoFocus multiline value={resolution} onChangeText={setResolution} maxLength={2000} placeholder="Replaced the faulty switch; all cameras back online. Client signed off." />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name={closingMs >= 0 ? "Check" : "Alert"} size={15} color={closingMs >= 0 ? color.ok : color.breach} />
                <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: closingMs >= 0 ? color.ok : color.breach }}>Closing now: SLA {closingMs >= 0 ? `met with ${span(closingMs / 60000)} to spare` : `missed by ${span(-closingMs / 60000)}`}</Text>
              </View>
              {/* On site: the client signs on this phone, and that closes it. */}
              <Pressable
                onPress={() => router.push({ pathname: "/sign-off", params: { id: ticket.id, resolution } })}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderWidth: 1.5, borderColor: color.forest700, backgroundColor: pressed ? color.forest50 : color.paper, borderRadius: 16 })}
              >
                <View style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, borderRadius: 12 }}>
                  <Icon name="Signature" size={20} color={color.paper} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.forest800 }}>Client signs on this phone</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>{ticket.desk === "field" ? "Hand it over: they check the work, sign and rate it" : "If they're with you: they check the work and sign"}</Text>
                </View>
                <Icon name="ChevronRight" size={18} color={color.forest700} />
              </Pressable>
            </>
          ) : (
            <>
              <T v="label">Note for the history · optional</T>
              <Input multiline value={note} onChangeText={setNote} maxLength={1000} placeholder={pick === "third_party" ? "Logged a fault; they're sending a tech." : "What changed?"} />
            </>
          )}
          {pick === "third_party" && <T v="small">The SLA clock pauses until you move it on; the wait is kept in the history.</T>}
          {pick === "waiting_client" && <T v="small">The SLA keeps running while you wait on the client.</T>}
          <ErrorLine text={error} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              style={{ flex: 1 }}
              label={busy ? "Saving…" : pick === "done" ? "Close ticket" : pick === current ? "Save details" : `Move to ${STATUS[pick]}`}
              disabled={busy || (pick === "third_party" && !on.trim()) || (pick === "done" && !resolution.trim())}
              onPress={() => void go(pick)}
            />
            <Button label="Cancel" tone="ghost" onPress={() => setPick(null)} />
          </View>
        </Animated.View>
      )}
    </View>
  );
}

/** Post a written update to the history; the team is told. */
export function UpdateComposer({ ticketId, onPosted }: { ticketId: string; onPosted: () => void }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={{ gap: 8 }}>
      <T v="label">Post an update</T>
      <Input multiline value={body} onChangeText={setBody} maxLength={2000} placeholder="Spoke to the client; they'll be on site from 14:00…" />
      <ErrorLine text={error} />
      <Button
        label={busy ? "Posting…" : "Post update"}
        icon="Send"
        disabled={busy || !body.trim()}
        onPress={async () => {
          setBusy(true);
          setError(null);
          const err = await postTicketUpdate(ticketId, body);
          setBusy(false);
          void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
          if (err) return setError(err);
          setBody("");
          onPosted();
        }}
      />
    </View>
  );
}
