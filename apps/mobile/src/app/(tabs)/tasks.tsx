import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View, type TextInputInstance, type ViewStyle } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AiMark } from "@/components/ai-mark";
import { frostedPaper, glass, glassInset, useTabBarSpace } from "@/components/glass";
import { useNow } from "@/components/tickets";
import { nextQuarter, TimePick } from "@/components/time-pick";
import { Avatar, Icon, T } from "@/components/ui";
import { SNAG_AI } from "@/lib/ai-types";
import { loadMyFollowUps, type FollowUp } from "@/lib/clients";
import { loadDirectory, loadTickets, type Person } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { useAuth } from "@/lib/session";
import {
  dayOf,
  endOfToday,
  freshSuggestions,
  groupTasks,
  hm,
  nineAm,
  planItems,
  smartTasks,
  whenLabel,
  type DayPlan,
  type SmartTask,
  type StoredTask,
  type TaskPriority,
  type TaskTicket,
} from "@/lib/smart-tasks";
import { supabase, topic } from "@/lib/supabase";
import { planMyDay, useStoredTasks, type TaskInput } from "@/lib/tasks";
import { color, font } from "@/lib/theme";
import { code, isOpen, type Ticket } from "@/lib/tickets";
import { drivesForWork, loadMyTrips, useTripsLive, type Trip } from "@/lib/trips";

/*
 * Tasks (2026-12-07): what to do next, the phone's side of the console's
 * /tasks. "Spotted for you" is worked out from your own work
 * (lib/smart-tasks.ts, an exact copy of the web's); keep one, tick it off
 * or put it aside. Your own tasks under it, by when they're due; admins
 * give tasks to anyone in the workspace. Snag AI orders it all into a plan.
 * Calm: short fades, a check that lands, nothing looping.
 */

const TONE: Record<SmartTask["tone"], string> = { breach: color.breach, risk: color.risk, forest: color.forest700, ochre: "#b7791f", harbour: "#2f5d8a", plum: "#5b3a73" };
const PRIORITY: Record<TaskPriority, { label: string; tone: string }> = { high: { label: "High", tone: color.breach }, normal: { label: "Normal", tone: color.forest700 }, low: { label: "Low", tone: color.ink3 } };
const SPOTTED_SHOWN = 4;

type Due = "none" | "today" | "tomorrow" | "week" | "keep";

const toTaskTicket = (t: Ticket): TaskTicket => ({
  id: t.id,
  code: code(t.number),
  title: t.title,
  client: t.client,
  clientId: t.clientId,
  desk: t.desk,
  status: t.status,
  level: t.priority,
  team: t.assignees.length ? t.assignees : t.assignee ? [t.assignee] : [],
  loggedBy: t.createdBy,
  createdAtMs: Date.parse(t.createdAt),
  dueAtMs: t.slaDueAt ? Date.parse(t.slaDueAt) : null,
  paused: t.slaPausedAt !== null,
  waitingOn: t.waitingOn,
  waitingRef: t.waitingRef,
  waitingSinceMs: t.waitingSince ? Date.parse(t.waitingSince) : null,
});

function go(s: SmartTask) {
  const t = s.target;
  if (t.kind === "ticket") router.push({ pathname: "/ticket/[id]", params: { id: t.id } });
  else if (t.kind === "client") router.push({ pathname: "/client/[id]", params: { id: t.id } });
  else if (t.kind === "trip") router.push("/trips");
  else router.navigate("/tickets");
}

const firstName = (p: Person | undefined) => p?.name.split(" ")[0] ?? "Someone";

/* ── Small pieces ───────────────────────────────────────────── */

function Chip({ label, on, onPress, dot, children }: { label: string; on: boolean; onPress: () => void; dot?: string; children?: ReactNode }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [
        { minHeight: 36, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 6 },
        on ? { backgroundColor: color.forest700, borderColor: color.forest700, boxShadow: "0px 8px 16px -10px rgba(26,79,67,0.8)" } : { ...frostedPaper, borderColor: "rgba(16,36,31,0.12)" },
        pressed && { opacity: 0.85 },
      ]}
    >
      {dot && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? color.paper : dot }} />}
      {children}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: on ? color.paper : color.ink2 }}>{label}</Text>
    </Pressable>
  );
}

function ToneTag({ tone, label }: { tone: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: `${tone}1c`, borderWidth: 1, borderColor: `${tone}38`, alignSelf: "flex-start" }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone }} />
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: tone, flexShrink: 1 }}>{label}</Text>
    </View>
  );
}

function SoftButton({ label, onPress, icon, tone = color.forest700 }: { label: string; onPress: () => void; icon?: "Plus" | "Check"; tone?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [glassInset, { borderRadius: 12, minHeight: 36, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 }, pressed && { opacity: 0.8 }]}>
      {icon && <Icon name={icon} size={15} color={tone} strokeWidth={2} />}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: tone }}>{label}</Text>
    </Pressable>
  );
}

function TickBox({ done, onPress, label }: { done: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={label}
      style={{ width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: done ? 0 : 1.5, borderColor: "rgba(16,36,31,0.25)", backgroundColor: done ? color.forest700 : "rgba(255,253,249,0.9)", boxShadow: done ? "0px 6px 12px -6px rgba(26,79,67,0.9)" : undefined }}
    >
      {done && (
        <Animated.View entering={ZoomIn.duration(200)}>
          <Icon name="Check" size={17} color={color.paper} strokeWidth={2.6} />
        </Animated.View>
      )}
    </Pressable>
  );
}

const card: ViewStyle = { ...glass, borderRadius: 22, padding: 14, gap: 12 };

/* ── The composer (new task, or change one you gave) ────────── */

function Composer({
  me,
  isAdmin,
  people,
  tickets,
  now,
  editing,
  onCancelEdit,
  onSubmit,
}: {
  me: string;
  isAdmin: boolean;
  people: Map<string, Person>;
  tickets: Ticket[];
  now: number;
  editing: StoredTask | null;
  onCancelEdit: () => void;
  onSubmit: (t: TaskInput) => Promise<string | null>;
}) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [due, setDue] = useState<Due>(editing?.dueAtMs ? "keep" : "none");
  const [priority, setPriority] = useState<TaskPriority>(editing?.priority ?? "normal");
  const [ticketId, setTicketId] = useState<string | null>(editing?.ticketId ?? null);
  const [owner, setOwner] = useState(editing?.owner ?? me);
  // A reminder pushed to their phone at a time (2026-12-08): none, keep the one set, at the due time, or a time picked.
  const [remind, setRemind] = useState<"none" | "keep" | "due" | "pick">(editing?.remindAtMs ? "keep" : "none");
  const [remindPick, setRemindPick] = useState(() => nextQuarter(now + 3600_000));
  const [focused, setFocused] = useState(Boolean(editing));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<TextInputInstance>(null);

  const open = focused || title.length > 0;
  const dueMs = due === "today" ? Math.max(endOfToday(now), now + 3600_000) : due === "tomorrow" ? nineAm(1, now) : due === "week" ? nineAm(7, now) : due === "keep" ? (editing?.dueAtMs ?? null) : null;
  const mineOpen = tickets.filter((t) => isOpen(t) && (t.assignees.includes(owner) || t.assignee === owner)).slice(0, 8);
  const ticketChoices = editing?.ticketId && !mineOpen.some((t) => t.id === editing.ticketId) ? [...tickets.filter((t) => t.id === editing.ticketId), ...mineOpen] : mineOpen;
  const everyone = [...people.values()].sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name)));
  const remindMs = remind === "keep" ? (editing?.remindAtMs ?? null) : remind === "due" ? dueMs : remind === "pick" ? remindPick : null;
  const valid = title.trim().length >= 2;

  const reset = () => {
    setTitle("");
    setNotes("");
    setDue("none");
    setPriority("normal");
    setTicketId(null);
    setOwner(me);
    setRemind("none");
    setFocused(false);
    setError(null);
  };

  const submit = async () => {
    if (!valid || busy) return;
    if (remindMs !== null && remind !== "keep" && remindMs <= Date.now()) return setError("Pick a reminder time that's still ahead.");
    setBusy(true);
    setError(null);
    const err = await onSubmit({ title, notes: notes || null, priority, dueAtMs: dueMs, remindAtMs: remindMs, ticketId, owner });
    setBusy(false);
    if (err) return setError(err);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (editing) onCancelEdit();
    else {
      reset();
      input.current?.blur();
    }
  };

  return (
    <View style={card}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: color.forest50 }}>
          <Icon name={editing ? "Sliders" : "Plus"} size={18} color={color.forest700} strokeWidth={2} />
        </View>
        <TextInput
          ref={input}
          value={title}
          onChangeText={(v) => setTitle(v.slice(0, 200))}
          onFocus={() => setFocused(true)}
          placeholder={editing ? "What's the task?" : "Add a task…"}
          placeholderTextColor={color.ink3}
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
          multiline
          submitBehavior="blurAndSubmit"
          style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 16, color: color.ink, paddingVertical: 6 }}
          accessibilityLabel={editing ? "What's the task" : "Add a task"}
        />
      </View>

      {open && (
        <Animated.View entering={FadeIn.duration(200)} style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <T v="label">When</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {editing?.dueAtMs ? <Chip label={whenLabel(editing.dueAtMs, now)} on={due === "keep"} onPress={() => setDue("keep")} /> : null}
              <Chip label="No date" on={due === "none"} onPress={() => setDue("none")} />
              <Chip label="Today" on={due === "today"} onPress={() => setDue("today")} />
              <Chip label="Tomorrow" on={due === "tomorrow"} onPress={() => setDue("tomorrow")} />
              <Chip label="In a week" on={due === "week"} onPress={() => setDue("week")} />
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <T v="label">Remind {owner === me ? "me" : firstName(people.get(owner))}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Chip label="No reminder" on={remind === "none"} onPress={() => setRemind("none")} />
              {editing?.remindAtMs ? <Chip label={whenLabel(editing.remindAtMs, now)} on={remind === "keep"} onPress={() => setRemind("keep")} /> : null}
              {dueMs !== null && <Chip label="At the due time" on={remind === "due"} onPress={() => setRemind("due")} />}
              <Chip label="Pick a time" on={remind === "pick"} onPress={() => setRemind("pick")} />
            </View>
            {remind === "pick" && <TimePick valueMs={remindPick} onChange={setRemindPick} nowMs={now} label="Reminder time" />}
            {remindMs !== null && <T v="small">{owner === me ? "Your phone" : `${firstName(people.get(owner))}'s phone`} buzzes {whenLabel(remindMs, now)}, even with Snaglist closed.</T>}
          </View>
          <View style={{ gap: 6 }}>
            <T v="label">Priority</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(["high", "normal", "low"] as const).map((p) => (
                <Chip key={p} label={PRIORITY[p].label} dot={PRIORITY[p].tone} on={priority === p} onPress={() => setPriority(p)} />
              ))}
            </View>
          </View>
          {isAdmin && !editing && everyone.length > 1 && (
            <View style={{ gap: 6 }}>
              <T v="label">For</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {everyone.map((p) => (
                  <Chip key={p.id} label={p.id === me ? "Me" : p.name} on={owner === p.id} onPress={() => setOwner(p.id)}>
                    <Avatar name={p.name} kit={kitFor(p.id)} size={20} />
                  </Chip>
                ))}
              </View>
              {owner !== me && <T v="small">{firstName(people.get(owner))} sees it came from you, and you see when it&apos;s done.</T>}
            </View>
          )}
          {ticketChoices.length > 0 && (
            <View style={{ gap: 6 }}>
              <T v="label">About a ticket</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Chip label="None" on={ticketId === null} onPress={() => setTicketId(null)} />
                {ticketChoices.map((t) => (
                  <Chip key={t.id} label={`${code(t.number)} · ${t.title}`} on={ticketId === t.id} onPress={() => setTicketId(t.id)} />
                ))}
              </View>
            </View>
          )}
          <TextInput
            value={notes}
            onChangeText={(v) => setNotes(v.slice(0, 2000))}
            placeholder="Notes (optional): who to call, what was said"
            placeholderTextColor={color.ink3}
            multiline
            style={[glassInset, { minHeight: 64, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 14, color: color.ink, textAlignVertical: "top" }]}
            accessibilityLabel="Notes"
          />
          {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              onPress={() => void submit()}
              disabled={!valid || busy}
              accessibilityRole="button"
              style={({ pressed }) => ({ flex: 1, minHeight: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, backgroundImage: "linear-gradient(160deg, #4e7d70 0%, #1a4f43 60%)", boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.3), 0px 12px 22px -12px rgba(26,79,67,0.9)", opacity: !valid || busy ? 0.5 : pressed ? 0.88 : 1 })}
            >
              <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>{editing ? "Save" : owner === me ? "Add task" : `Give it to ${firstName(people.get(owner))}`}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (editing) onCancelEdit();
                else reset();
                input.current?.blur();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [glassInset, { minHeight: 46, borderRadius: 14, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.8 }]}
            >
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink2 }}>Cancel</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

/* ── Snag AI's plan ─────────────────────────────────────────── */

type PlanState = { status: "idle" } | { status: "thinking" } | { status: "ready"; plan: DayPlan; atMs: number } | { status: "error"; error: string };

function PlanCard({ count, plan, onPlan, resolve }: { count: number; plan: PlanState; onPlan: () => void; resolve: (id: string) => string | null }) {
  const thinking = plan.status === "thinking";
  return (
    <View style={{ borderRadius: 22, padding: 16, gap: 12, overflow: "hidden", backgroundColor: "#2a2373", backgroundImage: "radial-gradient(circle at 100% 0%, rgba(198,243,107,0.28) 0%, rgba(198,243,107,0) 45%), linear-gradient(160deg, #3f35b8 0%, #1d1850 100%)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.18), 0px 18px 32px -18px rgba(29,24,80,0.8)" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" }}>
          <AiMark size={24} color="#ffffff" node={SNAG_AI.node} thinking={thinking} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 21, color: "#ffffff" }}>Plan my day</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 13, color: "rgba(255,255,255,0.72)" }}>Snag AI puts your tasks in order and says why.</Text>
        </View>
      </View>
      {plan.status === "ready" ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.92)" }}>{plan.plan.brief}</Text>
          {plan.plan.steps.map((step, i) => {
            const title = resolve(step.id);
            if (!title) return null;
            return (
              <Animated.View key={step.id} entering={FadeInDown.delay(i * 50).duration(280)} style={{ flexDirection: "row", gap: 10, padding: 10, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.08)" }}>
                <View style={{ width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: SNAG_AI.node }}>
                  <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: "#14123a" }}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, lineHeight: 19, color: "#ffffff" }}>{title}</Text>
                  {step.note ? <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: "rgba(255,255,255,0.72)" }}>{step.note}</Text> : null}
                </View>
              </Animated.View>
            );
          })}
          <Text style={{ fontFamily: font.ui, fontSize: 12, color: "rgba(255,255,255,0.55)" }}>Planned at {hm(plan.atMs)}. It only orders your tasks.</Text>
        </View>
      ) : plan.status === "error" ? (
        <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: "rgba(255,255,255,0.9)" }}>{plan.error}</Text>
      ) : (
        <Text style={{ fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: "rgba(255,255,255,0.75)" }}>
          {thinking ? "Reading your tasks…" : count ? `${count} thing${count === 1 ? "" : "s"} on your plate. Ask for the order to take them in.` : "Nothing on your plate right now."}
        </Text>
      )}
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          onPlan();
        }}
        disabled={!count || thinking}
        accessibilityRole="button"
        style={({ pressed }) => ({ alignSelf: "flex-start", minHeight: 42, paddingHorizontal: 16, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: SNAG_AI.node, opacity: !count || thinking ? 0.5 : pressed ? 0.85 : 1 })}
      >
        <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: "#14123a" }}>{thinking ? "Planning…" : plan.status === "ready" ? "Plan again" : "Plan my day"}</Text>
        <Icon name="ArrowRight" size={15} color="#14123a" strokeWidth={2} />
      </Pressable>
    </View>
  );
}

/* ── The screen ─────────────────────────────────────────────── */

export default function TasksTab() {
  const insets = useSafeAreaInsets();
  const bottom = useTabBarSpace();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id;
  const isAdmin = viewer?.role === "admin";
  const drives = drivesForWork(viewer);
  const now = useNow(30_000);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [follows, setFollows] = useState<FollowUp[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<StoredTask | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [plan, setPlan] = useState<PlanState>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);
  const { list: stored, ready, reload, actions } = useStoredTasks(orgId, me);

  const load = useCallback(async () => {
    if (!orgId || !me) return;
    const [t, p, f, tr] = await Promise.all([loadTickets(orgId), loadDirectory(orgId), loadMyFollowUps(orgId, me), drives ? loadMyTrips(me) : Promise.resolve([] as Trip[])]);
    setTickets(t);
    setPeople(p);
    setFollows(f);
    setTrips(tr);
  }, [orgId, me, drives]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useTripsLive(drives ? me : undefined, () => void (me && loadMyTrips(me).then(setTrips)));

  // Tickets and follow-ups change under you: reload (batched).
  useEffect(() => {
    if (!orgId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 300);
    };
    const ch = supabase
      .channel(topic(`tasks-work:${orgId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `org_id=eq.${orgId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_assignees", filter: `org_id=eq.${orgId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_activities", filter: `org_id=eq.${orgId}` }, later)
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [orgId, load]);

  const openTrip = trips.find((t) => !t.endedAt) ?? null;
  const smart = useMemo(
    () =>
      me
        ? smartTasks({
            me,
            isAdmin,
            tickets: tickets.map(toTaskTicket),
            followUps: follows.map((f) => ({ id: f.id, clientId: f.clientId, clientName: f.clientName, summary: f.summary, atMs: Date.parse(f.at) })),
            trip: openTrip ? { id: openTrip.id, purpose: openTrip.purpose, startedAtMs: Date.parse(openTrip.startedAt) } : null,
            nowMs: now,
          })
        : [],
    [me, isAdmin, tickets, follows, openTrip, now],
  );

  if (!viewer || !me || !orgId) return <View style={{ flex: 1 }} />;

  const fresh = ready ? freshSuggestions(smart, stored, me) : [];
  const mineOpen = stored.filter((t) => t.owner === me && t.doneAtMs === null);
  const doneToday = stored.filter((t) => t.owner === me && t.doneAtMs !== null && !t.dismissed && dayOf(t.doneAtMs) === dayOf(now)).sort((a, b) => b.doneAtMs! - a.doneAtMs!);
  const given = stored.filter((t) => t.createdBy === me && t.owner !== me).sort((a, b) => Number(a.doneAtMs !== null) - Number(b.doneAtMs !== null) || (a.dueAtMs ?? Infinity) - (b.dueAtMs ?? Infinity));
  const groups = groupTasks(mineOpen, now);
  const ticketById = new Map(tickets.map((t) => [t.id, t]));
  const spotted = showAll ? fresh : fresh.slice(0, SPOTTED_SHOWN);
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Johannesburg" }).format(new Date(now));

  const report = (err: string | null) => setError(err);
  const tick = (t: StoredTask) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void actions.setDone(t.id, t.doneAtMs === null).then(report);
  };
  const resolveSpotted = (s: SmartTask, how: "keep" | "done" | "dismiss") => {
    void Haptics.selectionAsync();
    void actions.resolve(s, how).then(report);
  };
  const options = (t: StoredTask) => {
    if (t.createdBy !== me) {
      Alert.alert(t.title, `${firstName(people.get(t.createdBy ?? ""))} gave you this task, so only they change it. Tick it off when it's done.`);
      return;
    }
    Alert.alert(t.title, undefined, [
      { text: "Change", onPress: () => setEditing(t) },
      { text: "Delete", style: "destructive", onPress: () => void actions.remove(t.id).then(report) },
      { text: "Cancel", style: "cancel" },
    ]);
  };
  const askPlan = async () => {
    setPlan({ status: "thinking" });
    const out = await planMyDay(orgId, planItems(fresh, mineOpen, now));
    setPlan("plan" in out ? { status: "ready", plan: out.plan, atMs: now } : { status: "error", error: out.error });
  };
  const resolvePlan = (id: string) => {
    if (id.startsWith("s:")) return smart.find((s) => `s:${s.key}` === id)?.title ?? null;
    return stored.find((t) => `t:${t.id}` === id && t.doneAtMs === null)?.title ?? null;
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "transparent" }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: bottom, gap: 16 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          colors={[color.forest700]}
          onRefresh={async () => {
            setRefreshing(true);
            reload();
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <Animated.View entering={FadeInDown.duration(380)}>
        <T v="label">{today}</T>
        <Text style={{ fontFamily: font.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: color.ink, marginTop: 4 }}>
          Your <Text style={{ fontFamily: font.displayItalic, color: color.forest700 }}>tasks.</Text>
        </Text>
        <T v="small" style={{ marginTop: 4 }}>
          {mineOpen.length} on your list · {fresh.length} spotted · {doneToday.length} done today
        </T>
      </Animated.View>

      <Composer key={editing?.id ?? "new"} me={me} isAdmin={isAdmin} people={people} tickets={tickets} now={now} editing={editing} onCancelEdit={() => setEditing(null)} onSubmit={(t) => (editing ? actions.update(editing.id, t) : actions.add(t))} />

      {error && (
        <View style={{ borderRadius: 14, padding: 12, backgroundColor: "rgba(251,233,230,0.92)", borderWidth: 1, borderColor: "rgba(179,38,30,0.2)" }}>
          <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: "#8c1d17" }}>{error}</Text>
        </View>
      )}

      {fresh.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <AiMark size={14} color={SNAG_AI.bg} node={SNAG_AI.bg} />
            <T v="label" style={{ flex: 1 }}>
              Spotted for you · {fresh.length}
            </T>
          </View>
          {spotted.map((s, i) => {
            const tone = TONE[s.tone];
            return (
              <Animated.View key={s.key} entering={FadeInDown.delay(i * 50).duration(320)} layout={LinearTransition} style={{ ...frostedPaper, borderWidth: 1, borderRadius: 20, overflow: "hidden" }}>
                <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: tone }} />
                <Pressable onPress={() => go(s)} accessibilityRole="button" accessibilityLabel={`${s.title}. ${s.subject}. ${s.cta}`} style={({ pressed }) => [{ padding: 14, paddingLeft: 18, gap: 6 }, pressed && { opacity: 0.85 }]}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, lineHeight: 20, color: color.ink }}>{s.title}</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink2 }}>{s.subject}</Text>
                  <ToneTag tone={tone} label={s.why} />
                </Pressable>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 14, paddingLeft: 18, paddingBottom: 14 }}>
                  <Pressable onPress={() => go(s)} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: tone, opacity: pressed ? 0.85 : 1 })}>
                    <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: color.paper }}>{s.cta}</Text>
                    <Icon name="ArrowRight" size={14} color={color.paper} strokeWidth={2} />
                  </Pressable>
                  <SoftButton label="Keep" icon="Plus" onPress={() => resolveSpotted(s, "keep")} />
                  <SoftButton label="Done" icon="Check" onPress={() => resolveSpotted(s, "done")} />
                  <SoftButton label="Not now" tone={color.ink2} onPress={() => resolveSpotted(s, "dismiss")} />
                </View>
              </Animated.View>
            );
          })}
          {fresh.length > SPOTTED_SHOWN && (
            <Pressable onPress={() => setShowAll((v) => !v)} hitSlop={8} style={{ alignSelf: "flex-start" }}>
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700 }}>{showAll ? "Show fewer" : `Show all ${fresh.length}`}</Text>
            </Pressable>
          )}
        </View>
      )}

      <PlanCard count={fresh.length + mineOpen.length} plan={plan} onPlan={() => void askPlan()} resolve={resolvePlan} />

      <View style={{ gap: 8 }}>
        <T v="label">Your list · {mineOpen.length}</T>
        {!ready ? (
          <View style={[card, { height: 70 }]} />
        ) : groups.length === 0 ? (
          <View style={[card, { alignItems: "center", paddingVertical: 24, gap: 6 }]}>
            <Icon name="Tasks" size={28} color={color.forest700} />
            <Text style={{ fontFamily: font.display, fontSize: 20, color: color.ink }}>A clear list.</Text>
            <T v="small" style={{ textAlign: "center" }}>
              {fresh.length ? "Keep something spotted above, or add your own." : "Add what you need to remember: a call to make, a part to order, a visit to book."}
            </T>
          </View>
        ) : (
          groups.map((g) => (
            <View key={g.key} style={{ gap: 6 }}>
              <Text style={{ fontFamily: font.uiBold, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase", color: g.key === "overdue" ? color.breach : color.ink3, marginTop: 4 }}>
                {g.label} · {g.tasks.length}
              </Text>
              {g.tasks.map((t, i) => {
                const ticket = t.ticketId ? ticketById.get(t.ticketId) : undefined;
                const late = t.dueAtMs !== null && t.dueAtMs < now;
                return (
                  <Animated.View key={t.id} entering={FadeInDown.delay(i * 40).duration(300)} layout={LinearTransition}>
                    <Pressable onLongPress={() => options(t)} delayLongPress={350} accessibilityHint="Long-press for more" style={({ pressed }) => [{ ...frostedPaper, borderWidth: 1, borderRadius: 18, padding: 12, flexDirection: "row", gap: 12, alignItems: "flex-start" }, t.priority === "high" && { borderLeftWidth: 3, borderLeftColor: color.breach }, pressed && { opacity: 0.9 }]}>
                      <TickBox done={false} onPress={() => tick(t)} label={`Done: ${t.title}`} />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={{ fontFamily: font.uiMedium, fontSize: 15, lineHeight: 20, color: color.ink }}>{t.title}</Text>
                        {t.notes ? <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>{t.notes}</Text> : null}
                        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                          {t.dueAtMs !== null && <Text style={{ fontFamily: late ? font.monoMedium : font.mono, fontSize: 11, color: late ? color.breach : color.ink3 }}>{late ? `was due ${whenLabel(t.dueAtMs, now)}` : whenLabel(t.dueAtMs, now)}</Text>}
                          {t.remindAtMs !== null && t.remindAtMs > now && (
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                              <Icon name="Bell" size={12} color={color.forest700} />
                              <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.forest700 }}>{whenLabel(t.remindAtMs, now)}</Text>
                            </View>
                          )}
                          {t.priority !== "normal" && <ToneTag tone={PRIORITY[t.priority].tone} label={PRIORITY[t.priority].label} />}
                          {ticket && (
                            <Pressable onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: ticket.id } })} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <Icon name="Ticket" size={13} color={color.forest700} />
                              <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: color.forest700 }}>
                                {code(ticket.number)}
                                {isOpen(ticket) ? "" : " · closed"}
                              </Text>
                            </Pressable>
                          )}
                          {t.createdBy && t.createdBy !== me && (
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                              <Avatar name={people.get(t.createdBy)?.name ?? "?"} kit={kitFor(t.createdBy)} size={18} />
                              <Text style={{ fontFamily: font.uiMedium, fontSize: 12, color: color.ink2 }}>
                                From <Text style={{ fontFamily: font.uiBold, color: kitFor(t.createdBy).bg }}>{firstName(people.get(t.createdBy))}</Text>
                              </Text>
                            </View>
                          )}
                        </View>
                      </View>
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>
          ))
        )}
      </View>

      {doneToday.length > 0 && (
        <View style={{ gap: 6 }}>
          <T v="label">Done today · {doneToday.length}</T>
          <View style={[card, { gap: 4, paddingVertical: 8 }]}>
            {doneToday.slice(0, 12).map((t) => (
              <Animated.View key={t.id} entering={FadeIn.duration(240)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
                <TickBox done onPress={() => tick(t)} label={`Not done: ${t.title}`} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 19, color: color.ink3, textDecorationLine: "line-through" }}>{t.title}</Text>
                  <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3 }}>{hm(t.doneAtMs!)}</Text>
                </View>
                <Pressable onPress={() => tick(t)} hitSlop={8} accessibilityRole="button">
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700 }}>Undo</Text>
                </Pressable>
              </Animated.View>
            ))}
          </View>
        </View>
      )}

      {isAdmin && given.length > 0 && (
        <View style={{ gap: 6 }}>
          <T v="label">Given by you · {given.length}</T>
          {given.slice(0, 20).map((t) => {
            const late = t.doneAtMs === null && t.dueAtMs !== null && t.dueAtMs < now;
            const p = people.get(t.owner);
            return (
              <Pressable key={t.id} onLongPress={() => options(t)} delayLongPress={350} style={{ ...frostedPaper, borderWidth: 1, borderRadius: 18, padding: 12, flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                <Avatar name={p?.name ?? "?"} kit={kitFor(t.owner)} size={30} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontFamily: font.uiMedium, fontSize: 14.5, lineHeight: 19, color: t.doneAtMs !== null ? color.ink3 : color.ink, textDecorationLine: t.doneAtMs !== null ? "line-through" : "none" }}>{t.title}</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>
                    For <Text style={{ fontFamily: font.uiBold, color: kitFor(t.owner).bg }}>{firstName(p)}</Text>
                  </Text>
                  {t.doneAtMs !== null ? <ToneTag tone={color.ok} label={`Done ${whenLabel(t.doneAtMs, now)}`} /> : late ? <ToneTag tone={color.breach} label={`Late · was due ${whenLabel(t.dueAtMs!, now)}`} /> : <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>{t.dueAtMs !== null ? `due ${whenLabel(t.dueAtMs, now)}` : "no date"}</Text>}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}
