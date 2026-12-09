import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View, type TextInputInstance, type ViewStyle } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AiMark } from "@/components/ai-mark";
import { useTabBarSpace } from "@/components/glass";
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
 * Calm: a check that lands, nothing looping. A plain work list since 2026-12-09.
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

/*
 * 2026-12-09 (the user, of the console's Tasks: "soooo AI slop"; then "do the
 * same on the phone"): a plain work list. A "Tasks" title with one count line,
 * Plan my day as a small button, one add box, the list, then what was spotted.
 * Plain paper panels with hairline rows; no greeting headline, purple card,
 * row-by-row fade-ins or a glass card per task.
 */
const panel: ViewStyle = { backgroundColor: color.paper, borderRadius: 18, borderWidth: 1, borderColor: "rgba(16,36,31,0.09)", boxShadow: "0px 10px 24px -20px rgba(16,36,31,0.45)", overflow: "hidden" };
const rowLine: ViewStyle = { borderTopWidth: 1, borderTopColor: "rgba(16,36,31,0.07)" };

function Panel({ title, count, children, right }: { title: string; count?: number; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={panel}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "rgba(16,36,31,0.08)" }}>
        <Text style={{ fontFamily: font.uiBold, fontSize: 12, letterSpacing: 0.9, textTransform: "uppercase", color: color.ink }}>{title}</Text>
        {count ? <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.ink3 }}>{count}</Text> : null}
        {right ? <View style={{ marginLeft: "auto" }}>{right}</View> : null}
      </View>
      {children}
    </View>
  );
}

/** A small square-cornered choice for the add box (not a pill). */
function Choice({ label, on, onPress, dot }: { label: string; on: boolean; onPress: () => void; dot?: string }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [
        { minHeight: 34, paddingHorizontal: 11, borderRadius: 9, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 6 },
        on ? { backgroundColor: color.forest700, borderColor: color.forest700 } : { backgroundColor: "#ffffff", borderColor: "rgba(16,36,31,0.14)" },
        pressed && { opacity: 0.8 },
      ]}
    >
      {dot && <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: on ? color.paper : dot }} />}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: on ? color.paper : color.ink2 }}>{label}</Text>
    </Pressable>
  );
}

/** One line of the add box: a label, then its choices (they wrap, never cut off). */
function ChoiceRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
      <Text style={{ width: 64, paddingTop: 9, fontFamily: font.uiSemibold, fontSize: 12.5, color: color.ink3 }}>{label}</Text>
      <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{children}</View>
    </View>
  );
}

/** A quiet text button for rows (Add to list, Done, Not now). */
function RowButton({ label, onPress, icon, muted, tone = color.forest700 }: { label: string; onPress: () => void; icon?: "Plus" | "Check" | "ArrowRight"; muted?: boolean; tone?: string }) {
  const c = muted ? color.ink3 : tone;
  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 9, borderRadius: 9, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: pressed ? "rgba(16,36,31,0.06)" : "transparent" })}>
      {icon && icon !== "ArrowRight" && <Icon name={icon} size={14} color={c} strokeWidth={2} />}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: c }}>{label}</Text>
      {icon === "ArrowRight" && <Icon name="ArrowRight" size={14} color={c} strokeWidth={2} />}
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
      style={{ width: 24, height: 24, borderRadius: 7, alignItems: "center", justifyContent: "center", borderWidth: done ? 0 : 1.5, borderColor: "rgba(16,36,31,0.28)", backgroundColor: done ? color.forest700 : "#ffffff" }}
    >
      {done && (
        <Animated.View entering={ZoomIn.duration(180)}>
          <Icon name="Check" size={15} color={color.paper} strokeWidth={2.6} />
        </Animated.View>
      )}
    </Pressable>
  );
}

/* ── The add box (new task, or change one you gave) ─────────── */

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
    <View style={[panel, { padding: 12, gap: 12 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, borderWidth: 1, borderColor: focused ? color.forest700 : "rgba(16,36,31,0.14)", backgroundColor: "#ffffff", paddingHorizontal: 12 }}>
        <Icon name={editing ? "Sliders" : "Plus"} size={18} color={color.forest700} strokeWidth={2} />
        <TextInput
          ref={input}
          value={title}
          onChangeText={(v) => setTitle(v.slice(0, 200))}
          onFocus={() => setFocused(true)}
          placeholder={editing ? "What's the task?" : "Add a task"}
          placeholderTextColor={color.ink3}
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
          multiline
          submitBehavior="blurAndSubmit"
          style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 16, color: color.ink, paddingVertical: 11 }}
          accessibilityLabel={editing ? "What's the task" : "Add a task"}
        />
      </View>

      {open && (
        <View style={{ gap: 10 }}>
          <ChoiceRow label="Due">
            {editing?.dueAtMs ? <Choice label={whenLabel(editing.dueAtMs, now)} on={due === "keep"} onPress={() => setDue("keep")} /> : null}
            <Choice label="No date" on={due === "none"} onPress={() => setDue("none")} />
            <Choice label="Today" on={due === "today"} onPress={() => setDue("today")} />
            <Choice label="Tomorrow" on={due === "tomorrow"} onPress={() => setDue("tomorrow")} />
            <Choice label="In a week" on={due === "week"} onPress={() => setDue("week")} />
          </ChoiceRow>
          <ChoiceRow label="Priority">
            {(["high", "normal", "low"] as const).map((p) => (
              <Choice key={p} label={PRIORITY[p].label} dot={PRIORITY[p].tone} on={priority === p} onPress={() => setPriority(p)} />
            ))}
          </ChoiceRow>
          <ChoiceRow label="Remind">
            <Choice label="No" on={remind === "none"} onPress={() => setRemind("none")} />
            {editing?.remindAtMs ? <Choice label={whenLabel(editing.remindAtMs, now)} on={remind === "keep"} onPress={() => setRemind("keep")} /> : null}
            {dueMs !== null && <Choice label="At the due time" on={remind === "due"} onPress={() => setRemind("due")} />}
            <Choice label="Pick a time" on={remind === "pick"} onPress={() => setRemind("pick")} />
          </ChoiceRow>
          {remind === "pick" && <TimePick valueMs={remindPick} onChange={setRemindPick} nowMs={now} label="Reminder time" />}
          {remindMs !== null && <T v="small">{owner === me ? "Your phone" : `${firstName(people.get(owner))}'s phone`} buzzes {whenLabel(remindMs, now)}, even with Snaglist closed.</T>}
          {isAdmin && !editing && everyone.length > 1 && (
            <ChoiceRow label="For">
              {everyone.map((p) => (
                <Choice key={p.id} label={p.id === me ? "Me" : p.name} dot={kitFor(p.id).bg} on={owner === p.id} onPress={() => setOwner(p.id)} />
              ))}
            </ChoiceRow>
          )}
          {owner !== me && <T v="small">{firstName(people.get(owner))} sees it came from you, and you see when it&apos;s done.</T>}
          {ticketChoices.length > 0 && (
            <ChoiceRow label="Ticket">
              <Choice label="None" on={ticketId === null} onPress={() => setTicketId(null)} />
              {ticketChoices.map((t) => (
                <Choice key={t.id} label={`${code(t.number)} · ${t.title}`} on={ticketId === t.id} onPress={() => setTicketId(t.id)} />
              ))}
            </ChoiceRow>
          )}
          <TextInput
            value={notes}
            onChangeText={(v) => setNotes(v.slice(0, 2000))}
            placeholder="Notes (optional): who to call, what was said"
            placeholderTextColor={color.ink3}
            multiline
            style={{ minHeight: 60, borderRadius: 12, borderWidth: 1, borderColor: "rgba(16,36,31,0.14)", backgroundColor: "#ffffff", paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.ui, fontSize: 14, color: color.ink, textAlignVertical: "top" }}
            accessibilityLabel="Notes"
          />
          {error && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: color.breach }}>{error}</Text>}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              onPress={() => void submit()}
              disabled={!valid || busy}
              accessibilityRole="button"
              style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: color.forest700, opacity: !valid || busy ? 0.45 : pressed ? 0.88 : 1 })}
            >
              <Text style={{ fontFamily: font.uiBold, fontSize: 15, color: color.paper }}>{editing ? "Save" : owner === me ? "Add" : `Give it to ${firstName(people.get(owner))}`}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (editing) onCancelEdit();
                else reset();
                input.current?.blur();
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 44, borderRadius: 12, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? "rgba(16,36,31,0.06)" : "transparent" })}
            >
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, color: color.ink2 }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

/* ── Snag AI's plan (only once asked) ──────────────────────── */

type PlanState = { status: "idle" } | { status: "thinking" } | { status: "ready"; plan: DayPlan; atMs: number } | { status: "error"; error: string };

function PlanPanel({ plan, onClose, resolve }: { plan: PlanState; onClose: () => void; resolve: (id: string) => string | null }) {
  return (
    <View style={[panel, { borderTopWidth: 3, borderTopColor: SNAG_AI.bg }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "rgba(16,36,31,0.08)" }}>
        <AiMark size={15} color={SNAG_AI.bg} node={SNAG_AI.bg} thinking={plan.status === "thinking"} />
        <Text style={{ flex: 1, fontFamily: font.uiBold, fontSize: 12, letterSpacing: 0.9, textTransform: "uppercase", color: color.ink }}>Your day, in order</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close the plan">
          <Icon name="Close" size={16} color={color.ink3} />
        </Pressable>
      </View>
      <View style={{ padding: 14, gap: 8 }}>
        {plan.status === "ready" ? (
          <>
            <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 20, color: color.ink2 }}>{plan.plan.brief}</Text>
            {plan.plan.steps.map((step, i) => {
              const title = resolve(step.id);
              if (!title) return null;
              return (
                <View key={step.id} style={{ flexDirection: "row", gap: 8 }}>
                  <Text style={{ width: 22, textAlign: "right", fontFamily: font.monoMedium, fontSize: 12, color: SNAG_AI.bg, paddingTop: 2 }}>{i + 1}.</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, lineHeight: 19, color: color.ink }}>{title}</Text>
                    {step.note ? <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>{step.note}</Text> : null}
                  </View>
                </View>
              );
            })}
            <Text style={{ fontFamily: font.ui, fontSize: 12, color: color.ink3 }}>Planned at {hm(plan.atMs)}. It only orders your tasks.</Text>
          </>
        ) : plan.status === "error" ? (
          <Text style={{ fontFamily: font.uiMedium, fontSize: 13.5, color: color.breach }}>{plan.error}</Text>
        ) : (
          <Text style={{ fontFamily: font.ui, fontSize: 13.5, color: color.ink3 }}>Snag AI is putting your tasks in order…</Text>
        )}
      </View>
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
  const overdue = mineOpen.filter((t) => t.dueAtMs !== null && t.dueAtMs < now).length + fresh.filter((s) => s.urgency < 0).length;
  const dueToday = groups.find((g) => g.key === "today")?.tasks.length ?? 0;
  const summary = [overdue && `${overdue} late`, dueToday && `${dueToday} due today`, mineOpen.length && `${mineOpen.length} on your list`, fresh.length && `${fresh.length} spotted`].filter(Boolean).join(" · ");
  const planCount = fresh.length + mineOpen.length;
  const thinking = plan.status === "thinking";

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
    void Haptics.selectionAsync();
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
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: bottom, gap: 14 }}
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.4, color: color.ink }}>Tasks</Text>
          <Text style={{ fontFamily: font.mono, fontSize: 11, lineHeight: 16, color: color.ink3 }}>{ready ? summary || "Nothing waiting on you" : " "}</Text>
        </View>
        <Pressable
          onPress={() => void askPlan()}
          disabled={!planCount || thinking}
          accessibilityRole="button"
          accessibilityHint="Snag AI puts your tasks in order and says why"
          style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(75,63,209,0.35)", backgroundColor: pressed ? "rgba(75,63,209,0.08)" : color.paper, flexDirection: "row", alignItems: "center", gap: 6, opacity: !planCount || thinking ? 0.45 : 1 })}
        >
          <AiMark size={15} color={SNAG_AI.bg} node={SNAG_AI.bg} thinking={thinking} />
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: SNAG_AI.bg }}>{thinking ? "Planning…" : plan.status === "ready" ? "Plan again" : "Plan my day"}</Text>
        </Pressable>
      </View>

      <Composer key={editing?.id ?? "new"} me={me} isAdmin={isAdmin} people={people} tickets={tickets} now={now} editing={editing} onCancelEdit={() => setEditing(null)} onSubmit={(t) => (editing ? actions.update(editing.id, t) : actions.add(t))} />

      {error && (
        <View style={{ borderRadius: 12, padding: 12, backgroundColor: "rgba(251,233,230,0.95)", borderWidth: 1, borderColor: "rgba(179,38,30,0.2)" }}>
          <Text style={{ fontFamily: font.uiMedium, fontSize: 13, color: "#8c1d17" }}>{error}</Text>
        </View>
      )}

      {plan.status !== "idle" && <PlanPanel plan={plan} onClose={() => setPlan({ status: "idle" })} resolve={resolvePlan} />}

      <Panel title="Your list" count={mineOpen.length}>
        {!ready ? (
          <Text style={{ padding: 14, fontFamily: font.ui, fontSize: 13.5, color: color.ink3 }}>Loading your tasks…</Text>
        ) : groups.length === 0 ? (
          <Text style={{ padding: 14, fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink3 }}>
            {fresh.length ? "Nothing on your list. Add one above, or add something spotted below." : "Nothing on your list. Add what you need to remember: a call to make, a part to order, a visit to book."}
          </Text>
        ) : (
          groups.map((g, gi) => (
            <View key={g.key} style={gi > 0 ? rowLine : undefined}>
              <Text style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4, fontFamily: font.uiBold, fontSize: 11.5, letterSpacing: 0.8, textTransform: "uppercase", color: g.key === "overdue" ? color.breach : color.ink3 }}>
                {g.label} · {g.tasks.length}
              </Text>
              {g.tasks.map((t, i) => {
                const ticket = t.ticketId ? ticketById.get(t.ticketId) : undefined;
                const late = t.dueAtMs !== null && t.dueAtMs < now;
                const meta = t.dueAtMs !== null || t.priority !== "normal" || ticket || (t.createdBy && t.createdBy !== me) || (t.remindAtMs !== null && t.remindAtMs > now);
                return (
                  <Pressable
                    key={t.id}
                    onLongPress={() => options(t)}
                    delayLongPress={350}
                    accessibilityHint="Long-press to change or delete"
                    style={({ pressed }) => [
                      { flexDirection: "row", gap: 12, alignItems: "flex-start", paddingHorizontal: 14, paddingVertical: 11, backgroundColor: pressed ? "rgba(16,36,31,0.04)" : "transparent" },
                      i > 0 && rowLine,
                      t.priority === "high" && { borderLeftWidth: 3, borderLeftColor: color.breach, paddingLeft: 11 },
                    ]}
                  >
                    <TickBox done={false} onPress={() => tick(t)} label={`Done: ${t.title}`} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ fontFamily: font.uiMedium, fontSize: 15, lineHeight: 20, color: color.ink }}>{t.title}</Text>
                      {t.notes ? <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>{t.notes}</Text> : null}
                      {meta ? (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                          {t.dueAtMs !== null && <Text style={{ fontFamily: late ? font.monoMedium : font.mono, fontSize: 11, color: late ? color.breach : color.ink3 }}>{late ? `was due ${whenLabel(t.dueAtMs, now)}` : whenLabel(t.dueAtMs, now)}</Text>}
                          {t.remindAtMs !== null && t.remindAtMs > now && (
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                              <Icon name="Bell" size={12} color={color.forest700} />
                              <Text style={{ fontFamily: font.mono, fontSize: 11, color: color.forest700 }}>{whenLabel(t.remindAtMs, now)}</Text>
                            </View>
                          )}
                          {t.priority !== "normal" && <Text style={{ fontFamily: font.uiSemibold, fontSize: 12, color: PRIORITY[t.priority].tone }}>{PRIORITY[t.priority].label}</Text>}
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
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))
        )}
      </Panel>

      {fresh.length > 0 && (
        <Panel title="Spotted for you" count={fresh.length}>
          {spotted.map((s, i) => {
            const tone = TONE[s.tone];
            return (
              <View key={s.key} style={[{ borderLeftWidth: 3, borderLeftColor: tone }, i > 0 && rowLine]}>
                <Pressable onPress={() => go(s)} accessibilityRole="button" accessibilityLabel={`${s.title}. ${s.subject}. ${s.cta}`} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 12, paddingRight: 14, paddingTop: 11, opacity: pressed ? 0.8 : 1 })}>
                  {/* Tapping the row opens it (2026-12-09: the open button pushed "Not now" onto a second line). */}
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, lineHeight: 20, color: color.ink }}>{s.title}</Text>
                    <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink2 }}>{s.subject}</Text>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 12.5, lineHeight: 17, color: tone }}>{s.why}</Text>
                  </View>
                  <Icon name="ArrowRight" size={16} color={color.ink3} strokeWidth={1.8} />
                </Pressable>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 2, paddingHorizontal: 3, paddingTop: 2, paddingBottom: 6 }}>
                  <RowButton label="Add to list" icon="Plus" onPress={() => resolveSpotted(s, "keep")} />
                  <RowButton label="Done" icon="Check" onPress={() => resolveSpotted(s, "done")} />
                  <RowButton label="Not now" muted onPress={() => resolveSpotted(s, "dismiss")} />
                </View>
              </View>
            );
          })}
          {fresh.length > SPOTTED_SHOWN && (
            <View style={[rowLine, { paddingHorizontal: 5, paddingVertical: 3 }]}>
              <RowButton label={showAll ? "Show fewer" : `Show all ${fresh.length}`} onPress={() => setShowAll((v) => !v)} />
            </View>
          )}
        </Panel>
      )}

      {doneToday.length > 0 && (
        <Panel title="Done today" count={doneToday.length}>
          {doneToday.slice(0, 12).map((t, i) => (
            <View key={t.id} style={[{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 9 }, i > 0 && rowLine]}>
              <TickBox done onPress={() => tick(t)} label={`Not done: ${t.title}`} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.ui, fontSize: 14, lineHeight: 19, color: color.ink3, textDecorationLine: "line-through" }}>{t.title}</Text>
                <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: color.ink3 }}>{hm(t.doneAtMs!)}</Text>
              </View>
              <RowButton label="Undo" muted onPress={() => tick(t)} />
            </View>
          ))}
        </Panel>
      )}

      {isAdmin && given.length > 0 && (
        <Panel title="Given by you" count={given.length}>
          {given.slice(0, 20).map((t, i) => {
            const late = t.doneAtMs === null && t.dueAtMs !== null && t.dueAtMs < now;
            const p = people.get(t.owner);
            return (
              <Pressable key={t.id} onLongPress={() => options(t)} delayLongPress={350} style={({ pressed }) => [{ flexDirection: "row", gap: 10, alignItems: "flex-start", paddingHorizontal: 14, paddingVertical: 10, backgroundColor: pressed ? "rgba(16,36,31,0.04)" : "transparent" }, i > 0 && rowLine]}>
                <Avatar name={p?.name ?? "?"} kit={kitFor(t.owner)} size={28} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: font.uiMedium, fontSize: 14.5, lineHeight: 19, color: t.doneAtMs !== null ? color.ink3 : color.ink, textDecorationLine: t.doneAtMs !== null ? "line-through" : "none" }}>{t.title}</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12.5, color: color.ink3 }}>
                    For <Text style={{ fontFamily: font.uiBold, color: kitFor(t.owner).bg }}>{firstName(p)}</Text>
                    {"  "}
                    <Text style={{ fontFamily: late ? font.monoMedium : font.mono, fontSize: 11, color: t.doneAtMs !== null ? color.ok : late ? color.breach : color.ink3 }}>
                      {t.doneAtMs !== null ? `done ${whenLabel(t.doneAtMs, now)}` : late ? `late · was due ${whenLabel(t.dueAtMs!, now)}` : t.dueAtMs !== null ? `due ${whenLabel(t.dueAtMs, now)}` : "no date"}
                    </Text>
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Panel>
      )}
    </ScrollView>
  );
}
