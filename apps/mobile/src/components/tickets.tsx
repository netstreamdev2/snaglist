import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import type { Person } from "@/lib/data";
import { color, font } from "@/lib/theme";
import { clock, code, DESKS, PRIORITY, sla, SLA_COLOR, STATUS, type Ticket } from "@/lib/tickets";
import { TeamStack } from "./person-select";

/** Priority as a little thermometer: a square bulb in its colour, and the tube filled 1/5 (Low) to 5/5 (Immediate). */
export function Thermo({ priority, size = 14, track = color.sand400 }: { priority: Ticket["priority"]; size?: number; track?: string }) {
  const level = { low: 1, medium: 2, high: 3, urgent: 4, immediate: 5 }[priority] ?? 1;
  const tone = PRIORITY[priority].tone;
  const h = 9 * (level / 5);
  return (
    <Svg width={size * 0.66} height={size} viewBox="0 0 10 16" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={3} y={0.75} width={4} height={10.5} fill="none" stroke={track} strokeWidth={1.5} />
      <Rect x={4.25} y={10.5 - h} width={1.5} height={h} fill={tone} />
      <Rect x={0.75} y={10} width={8.5} height={5.25} fill={tone} />
    </Svg>
  );
}

/** The current time, ticking (every second by default). */
export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

/** The SLA clock for one ticket: time left, at risk, breached, paused, met or missed. */
export function SlaChip({ ticket, now, big = false }: { ticket: Ticket; now: number; big?: boolean }) {
  const s = sla(ticket, now);
  const c = SLA_COLOR[s.state];
  const text =
    s.state === "paused" ? `Paused · ${clock(s.msLeft)}` : s.state === "met" ? "SLA met" : s.state === "missed" ? "SLA missed" : s.state === "breached" ? clock(s.msLeft) : `${clock(s.msLeft)} left`;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: c, paddingHorizontal: big ? 8 : 6, height: big ? 28 : 22, backgroundColor: s.state === "breached" ? "#fbe9e6" : s.state === "risk" ? "#fdf1e2" : color.paper }}>
      <View style={{ width: 6, height: 6, backgroundColor: c }} />
      <Text style={{ fontFamily: font.monoMedium, fontSize: big ? 12 : 10, color: c, letterSpacing: 0.3 }}>{text}</Text>
    </View>
  );
}

/** The SLA as a compact column: a word on top, the time under it, never wider than its column. */
export function SlaColumn({ ticket, now, width = 84 }: { ticket: Ticket; now: number; width?: number }) {
  const s = sla(ticket, now);
  const c = SLA_COLOR[s.state];
  const word = s.state === "paused" ? "Paused" : s.state === "met" ? "Met" : s.state === "missed" ? "Missed" : s.state === "breached" ? "Over" : s.state === "risk" ? "At risk" : "Left";
  const time = s.state === "met" || s.state === "missed" ? "SLA" : clock(Math.abs(s.msLeft)).replace(" over", "");
  const bg = s.state === "breached" || s.state === "missed" ? "#fbe9e6" : s.state === "risk" ? "#fdf1e2" : color.sand50;
  return (
    <View style={{ width, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 6, backgroundColor: bg, borderLeftWidth: 1, borderLeftColor: color.sand300 }}>
      <Text numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 8.5, letterSpacing: 0.9, textTransform: "uppercase", color: c }}>
        {word}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: font.monoMedium, fontSize: 16, color: c }}>
        {time}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 }}>
        <Thermo priority={ticket.priority} size={11} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: font.monoMedium, fontSize: 8.5, letterSpacing: 0.6, textTransform: "uppercase", color: PRIORITY[ticket.priority].tone }}>
          {PRIORITY[ticket.priority].label}
        </Text>
      </View>
    </View>
  );
}

/** A ticket in a list: desk colour down the left; number, title, client, status and who has it; the SLA in its own column. */
export function TicketRow({ ticket, now, people, onPress }: { ticket: Ticket; now: number; people: Map<string, Person>; onPress: () => void }) {
  const desk = DESKS[ticket.desk];
  const team = (ticket.assignees.length ? ticket.assignees : ticket.assignee ? [ticket.assignee] : []).map((id) => people.get(id)).filter((p): p is Person => Boolean(p));
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", backgroundColor: color.paper, borderWidth: 1, borderColor: color.sand300 }, pressed && { backgroundColor: color.sand50 }]}>
      <View style={{ width: 5, backgroundColor: desk.kit.bg }} />
      <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 11, gap: 5 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.monoMedium, fontSize: 10.5, color: color.ink3, letterSpacing: 0.4 }}>
          <Text style={{ color: color.ink }}>{code(ticket.number)}</Text>
          <Text style={{ color: desk.kit.bg }}>{"  "}{ticket.category ?? desk.label}</Text>
        </Text>
        <Text numberOfLines={2} style={{ fontFamily: font.uiSemibold, fontSize: 15, lineHeight: 20, color: color.ink }}>
          {ticket.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>
            {ticket.client ?? "No client"} · {STATUS[ticket.status]}
          </Text>
          {team.length ? (
            <TeamStack people={team} size={22} max={3} />
          ) : (
            <View style={{ height: 20, paddingHorizontal: 5, borderWidth: 1, borderStyle: "dashed", borderColor: color.sand500, justifyContent: "center" }}>
              <Text style={{ fontFamily: font.mono, fontSize: 8.5, color: color.sand700, letterSpacing: 0.6 }}>NOBODY</Text>
            </View>
          )}
        </View>
      </View>
      <SlaColumn ticket={ticket} now={now} />
    </Pressable>
  );
}

/**
 * The ticket shape (the user's one exception to "no ticket motifs", on
 * the web's SLA countdown and the phone's new-ticket button): a sharp
 * rectangle with a half-round notch cut from each side.
 */
export function TicketShape({ width, height, fill, notch = 7, stroke }: { width: number; height: number; fill: string; notch?: number; stroke?: string }) {
  const y = height / 2;
  const d = `M0 0 H${width} V${y - notch} A${notch} ${notch} 0 0 0 ${width} ${y + notch} V${height} H0 V${y + notch} A${notch} ${notch} 0 0 0 0 ${y - notch} Z`;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
      <Path d={d} fill={fill} stroke={stroke} strokeWidth={stroke ? 1 : 0} />
    </Svg>
  );
}

/**
 * A ticket outline cut across its width: half-round notches in the top
 * and bottom edges at `cut`, like the web's SLA countdown ticket.
 */
export function CutTicketShape({ width, height, cut, fill, notch = 8, stroke }: { width: number; height: number; cut: number; fill: string; notch?: number; stroke?: string }) {
  const d = `M0 0 H${cut - notch} A${notch} ${notch} 0 0 0 ${cut + notch} 0 H${width} V${height} H${cut + notch} A${notch} ${notch} 0 0 0 ${cut - notch} ${height} H0 Z`;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
      <Path d={d} fill={fill} stroke={stroke} strokeWidth={stroke ? 1 : 0} />
    </Svg>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const hms = (ms: number) => {
  const s = Math.floor(Math.abs(ms) / 1000);
  return `${ms < 0 ? "-" : ""}${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
};

/**
 * The SLA countdown ticket for Today: compact, ticket-shaped, ticking
 * every second. The stub on the right holds the clock; the body names
 * the ticket. Red when breached, amber when at risk.
 */
export function SlaTicket({ ticket, now, onPress }: { ticket: Ticket; now: number; onPress: () => void }) {
  const [w, setW] = useState(0);
  const s = sla(ticket, now);
  const tone = s.state === "breached" ? color.breach : s.state === "risk" ? color.risk : s.state === "paused" ? color.ink3 : color.ok;
  const H = 92;
  const stub = 128;
  return (
    <Pressable onPress={onPress} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={({ pressed }) => [{ height: H, flexDirection: "row" }, pressed && { opacity: 0.92 }]}>
      {w > 0 && <CutTicketShape width={w} height={H} cut={w - stub} fill={color.paper} stroke={s.state === "breached" ? "#e7b3ab" : color.sand300} />}
      {/* Tear line between body and stub */}
      {w > 0 && (
        <View style={{ position: "absolute", left: w - stub - 0.5, top: 12, bottom: 12, width: 1, borderLeftWidth: 1, borderStyle: "dashed", borderColor: color.sand400 }} />
      )}
      <View style={{ width: 5, backgroundColor: DESKS[ticket.desk].kit.bg, marginVertical: 0 }} />
      <View style={{ flex: 1, paddingHorizontal: 12, justifyContent: "center", gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ fontFamily: font.monoMedium, fontSize: 10.5, color: color.ink }}>{code(ticket.number)}</Text>
          <Thermo priority={ticket.priority} size={13} />
          <Text numberOfLines={1} style={{ fontFamily: font.monoMedium, fontSize: 10, letterSpacing: 0.4, textTransform: "uppercase", color: PRIORITY[ticket.priority].tone }}>{PRIORITY[ticket.priority].label}</Text>
        </View>
        <Text numberOfLines={2} style={{ fontFamily: font.uiSemibold, fontSize: 14, lineHeight: 18, color: color.ink }}>
          {ticket.title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>
          {ticket.client ?? DESKS[ticket.desk].label}
        </Text>
      </View>
      <View style={{ width: stub, alignItems: "center", justifyContent: "center", gap: 2 }}>
        <Text style={{ fontFamily: font.mono, fontSize: 8.5, letterSpacing: 1, color: tone, textTransform: "uppercase" }}>
          {s.state === "breached" ? "Breached" : s.state === "risk" ? "At risk" : s.state === "paused" ? "Paused" : "SLA left"}
        </Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontFamily: font.monoMedium, fontSize: 21, color: tone, paddingHorizontal: 8 }}>
          {hms(s.msLeft)}
        </Text>
        <View style={{ width: stub - 36, height: 3, backgroundColor: color.sand200, marginTop: 4 }}>
          <View style={{ width: `${Math.round(s.fraction * 100)}%`, height: 3, backgroundColor: tone }} />
        </View>
      </View>
    </Pressable>
  );
}
