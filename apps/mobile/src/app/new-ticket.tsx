import { BlurTargetView } from "expo-blur";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Alert, BackHandler, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Frost } from "@/components/glass";
import { DESK_LOOK, DeskPortals } from "@/components/stage/desks";
import { AI_LIME, GoButton, land, SmokeButton, StageWorld, tint, type By } from "@/components/stage/kit";
import { LiveTicket } from "@/components/stage/live";
import { Narrator, type AiStatusWord, type Insight } from "@/components/stage/narrator";
import { BadStep, type PriorityBy } from "@/components/stage/step-bad";
import { Finale, ReviewStep, type Missing, type ReviewLine } from "@/components/stage/step-review";
import { suggestedFor, TeamStep } from "@/components/stage/step-team";
import { WhereStep } from "@/components/stage/step-where";
import { WrongStep, type MarkColors, type Pick } from "@/components/stage/step-wrong";
import { blankWriteup, WriteupStep } from "@/components/stage/step-writeup";
import { Icon } from "@/components/ui";
import { HEALTH, loadClients, NO_WHERE, primaryContact, type Client, type Where } from "@/lib/clients";
import { attachFile, createTicket, loadDirectory, loadTicketSetup, loadTickets, type LocalFile, type Person } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { goBack } from "@/lib/nav";
import { useAuth } from "@/lib/session";
import { color, font } from "@/lib/theme";
import { useAssist, useDraft, type AiPayload } from "@/lib/ticket-ai";
import {
  EMPTY_WRITEUP,
  SYMPTOMS,
  formatWriteup,
  impactLabel,
  marks as markNotes,
  minutesWords,
  priorityFrom,
  similarTickets,
  sinceLabel,
  spot,
  spotWhere,
  titleFromNotes,
  urgencyLabel,
  words,
  type ClientLike,
  type Desk,
  type Impact,
  type Level,
  type Since,
  type TicketAssist,
  type Urgency,
  type Writeup,
} from "@/lib/ticket-intake";
import { guessPriority, openDuplicate, type PastTicket } from "@/lib/ticket-suggest";
import { duration, isOpen, PRIORITY, type Ticket } from "@/lib/tickets";
import { deskOn } from "@/lib/modules";
import { useModules } from "@/lib/workspace-modules";

/*
 * Logging a ticket on the phone (2026-12-05): the console's stage, shrunk
 * into a pocket with all its power (the user: "like Tony Stark… in a cave
 * with a box of scraps"). Which desk · 1 what's wrong (marked as you type,
 * or spoken) · 2 how bad (impact × urgency → priority → SLA) · 3 who it's
 * for (spotted from the words) · 4 the write-up (Snag AI writes it as you
 * arrive) · 5 who's on it · 6 check and log. The ticket card builds itself
 * at the top; Snag AI narrates over the bottom bar.
 *
 * Calm on purpose: the console's drama made the phone "feel like a video
 * game and not a serious app" (the user, 2026-12-05). Short fades, a soft
 * glow where a value lands, no flights, floods, bursts or flashes.
 *
 * Every value is yours (set by hand, never overwritten) or filled in (from
 * the words, Snag AI's read or the records), and marked so. The same rules
 * as the console's stage (components/tickets/intake/log-ticket.tsx), with
 * lib/ticket-intake.ts an exact copy.
 */

const STEPS = [
  { key: "wrong", label: "What's wrong", next: "How bad is it?" },
  { key: "bad", label: "How bad", next: "Who's it for?" },
  { key: "where", label: "Who for", next: "Write it up" },
  { key: "writeup", label: "Write-up", next: "Who's on it?" },
  { key: "team", label: "Who's on it", next: "Check and log" },
  { key: "review", label: "Log it", next: "" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];
type Scene = StepKey | "desk";

const DEFAULT_SLA: Record<Level, number> = { immediate: 60, urgent: 240, high: 480, medium: 1440, low: 4320 };
const dueClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", hour: "2-digit", minute: "2-digit" });
const orderOf = (s: Scene) => (s === "desk" ? -1 : STEPS.findIndex((x) => x.key === s));
const isDesk = (v: unknown): v is Desk => v === "support" || v === "field" || v === "dev";

type Snapshot = { aiTitle: string | null; titleMine: string | undefined; writeup: Writeup; aiWriteup: Writeup | null; estimate: number | null };
type Stamp = { words: string[]; priority: Level; clientId: string | null; answers: string };

export default function NewTicket() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.workspace?.id;
  const me = viewer?.id ?? "";
  const isAdmin = viewer?.role === "admin";
  const params = useLocalSearchParams<{ client?: string; desk?: string }>();
  // Desks the workspace uses (Settings → Features on the console); Support is always there.
  const modules = useModules(orgId);
  const desks = (["support", "field", "dev"] as Desk[]).filter((d) => deskOn(d, modules));
  const startDesk = isDesk(params.desk) && deskOn(params.desk, modules) ? params.desk : undefined;

  /* ── The workspace's records ── */
  const [clients, setClients] = useState<Client[]>([]);
  const [setup, setSetup] = useState<{ categories: string[]; minutes: Record<Level, number> } | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  /* ── Where we are on the stage ── */
  const [step, setStep] = useState<Scene>(startDesk ? "wrong" : "desk");
  const [visited, setVisited] = useState<StepKey[]>(["wrong"]);
  const [finale, setFinale] = useState<{ number: number; id: string; told: string } | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true));
    const b = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  /* ── What the person set ── */
  const [desk, setDesk] = useState<Desk | null>(startDesk ?? null);
  const [notes, setNotes] = useState("");
  const [symOn, setSymOn] = useState<string[]>([]);
  const [symOff, setSymOff] = useState<string[]>([]);
  // undefined = follow what's filled in; a value (or null) = theirs.
  const [impactMine, setImpactMine] = useState<Impact | null | undefined>(undefined);
  const [urgencyMine, setUrgencyMine] = useState<Urgency | null | undefined>(undefined);
  const [sinceMine, setSinceMine] = useState<Since | null | undefined>(undefined);
  const [priorityMine, setPriorityMine] = useState<Level | undefined>(undefined);
  const [categoryMine, setCategoryMine] = useState<string | null | undefined>(undefined);
  const [whereMine, setWhereMine] = useState<Where | undefined>(undefined);
  const [titleMine, setTitleMine] = useState<string | undefined>(undefined);
  const [writeup, setWriteup] = useState<Writeup>(EMPTY_WRITEUP);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [team, setTeam] = useState<string[]>([]);
  const [lead, setLead] = useState<string | null>(null);
  // Who can see it: everyone, or only the people picked (plus whoever logs it and the team).
  const [isPrivate, setPrivate] = useState(false);
  const [viewers, setViewers] = useState<string[]>([]);
  const [photos, setPhotos] = useState<LocalFile[]>([]);
  const [voices, setVoices] = useState<LocalFile[]>([]);
  const [hideDeskHint, setHideDeskHint] = useState<Desk | null>(null);

  /* ── What Snag AI said ── */
  const [reads, setReads] = useState<TicketAssist | null>(null);
  const [aiTitle, setAiTitle] = useState<string | null>(null);
  const [aiWriteup, setAiWriteup] = useState<Writeup | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [revealKey, setRevealKey] = useState(0);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [stamp, setStamp] = useState<Stamp | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    let live = true;
    void loadClients(orgId).then((c) => {
      if (!live) return;
      setClients(c);
      // "Log a call for them" from a client's screen starts with that client.
      const first = c.find((x) => x.id === params.client);
      if (first) setWhereMine((w) => w ?? { ...NO_WHERE, clientId: first.id, siteId: first.sites.length === 1 ? first.sites[0]!.id : null, contactId: primaryContact(first)?.id ?? null });
    });
    void Promise.all([loadTicketSetup(orgId), loadDirectory(orgId), loadTickets(orgId)]).then(([s, d, t]) => {
      if (!live) return;
      setSetup(s);
      setPeople([...d.values()]);
      setTickets(t);
    });
    return () => {
      live = false;
    };
  }, [orgId, params.client]);

  const categories = setup?.categories ?? [];
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const load = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of tickets) if (isOpen(t)) for (const id of t.assignees) n.set(id, (n.get(id) ?? 0) + 1);
    return n;
  }, [tickets]);

  // The heavier reading (every client, every past ticket) follows the typing a beat behind.
  const later = useDeferredValue(notes);

  /* ── Reading the words ── */
  const likeClients = clients as unknown as ClientLike[];
  const spotted = useMemo(() => (desk ? spot(desk, later) : { symptoms: [], impact: null, urgency: null, since: null }), [desk, later]);
  const spottedWhere = useMemo(() => spotWhere(later, likeClients, desk), [later, likeClients, desk]);
  const where: Where = whereMine ?? (spottedWhere ? { ...NO_WHERE, clientId: spottedWhere.clientId, siteId: spottedWhere.siteId, contactId: spottedWhere.contactId, assetId: spottedWhere.assetId } : NO_WHERE);
  const whereBy: By = whereMine ? "you" : spottedWhere ? "spotted" : null;
  const client = clients.find((c) => c.id === where.clientId) ?? null;
  const site = client?.sites.find((s) => s.id === where.siteId) ?? null;
  const contact = client?.contacts.find((k) => k.id === where.contactId) ?? null;
  const asset = site?.assets.find((a) => a.id === where.assetId) ?? null;
  const clientName = client?.name ?? (where.newClient.trim() || null);
  const hue = desk ? DESK_LOOK[desk].hue : color.forest700;

  /* ── What's wrong: the desk's picks, on by hand, by the words or by Snag AI ── */
  const deskPicks = useMemo(() => (desk ? SYMPTOMS[desk] : []), [desk]);
  const picks: Pick[] = useMemo(() => {
    const fromWords = new Set(spotted.symptoms.map((s) => s.key));
    const fromAi = new Set<string>();
    const extras: string[] = [];
    for (const label of reads?.symptoms ?? []) {
      const l = label.toLowerCase();
      const hit = deskPicks.find((s) => s.label.toLowerCase() === l || s.words.test(l));
      if (hit) fromAi.add(hit.key);
      else if (!extras.some((x) => x.toLowerCase() === l)) extras.push(label);
    }
    const one = (key: string, label: string, group: string, auto: By): Pick => {
      const mine = symOn.includes(key);
      const on = mine || (!symOff.includes(key) && auto !== null);
      return { key, label, group, on, by: mine ? "you" : on ? auto : null };
    };
    return [
      ...deskPicks.map((s) => one(s.key, s.label, s.group, fromWords.has(s.key) ? "spotted" : fromAi.has(s.key) ? "ai" : null)),
      ...extras.slice(0, 4).map((label) => one(`ai:${label.toLowerCase()}`, label, "Snag AI", "ai")),
    ];
  }, [deskPicks, spotted, reads, symOn, symOff]);
  const onPicks = picks.filter((p) => p.on);
  const symptomLabels = onPicks.map((p) => p.label);
  const pickFacts = onPicks.map((p) => deskPicks.find((s) => s.key === p.key)).filter((s) => s !== undefined);

  const toggle = (key: string) => {
    const p = picks.find((x) => x.key === key);
    if (!p) return;
    if (p.on) {
      setSymOn((s) => s.filter((k) => k !== key));
      setSymOff((s) => (s.includes(key) ? s : [...s, key]));
    } else {
      setSymOff((s) => s.filter((k) => k !== key));
      setSymOn((s) => [...s, key]);
      land("tags");
    }
  };

  /* ── How bad: theirs, else Snag AI's read, else the words ── */
  const follow = <T,>(mine: T | null | undefined, ai: T | null | undefined, fromWords: T | null | undefined): [T | null, By] =>
    mine !== undefined ? [mine, mine === null ? null : "you"] : ai ? [ai, "ai"] : fromWords ? [fromWords, "spotted"] : [null, null];
  const [impact, impactBy] = follow(impactMine, reads?.impact, spotted.impact);
  const [urgency, urgencyBy] = follow(urgencyMine, reads?.urgency, spotted.urgency ?? pickFacts.find((s) => s.urgency)?.urgency);
  const [since, sinceBy] = follow(sinceMine, reads?.since, spotted.since);
  const [category, categoryBy] = follow(
    categoryMine,
    reads?.category && categories.includes(reads.category) ? reads.category : null,
    pickFacts.map((s) => s.category).find((c) => c && categories.includes(c)),
  );

  /* ── The title: theirs, else Snag AI's, else the first sentence ── */
  const localTitle = titleFromNotes(later);
  const autoTitle = aiTitle ?? (localTitle.length >= 8 ? localTitle : "");
  const title = titleMine ?? autoTitle;
  const titleBy: By = titleMine !== undefined ? "you" : aiTitle ? "ai" : autoTitle ? "spotted" : null;

  /* ── Past tickets: how it was fixed before, and whether it's already open ── */
  const pastSuggest = useMemo<PastTicket[]>(() => tickets.map((t) => ({ number: t.number, title: t.title, desk: t.desk, priority: t.priority, category: t.category, client: t.client, clientId: t.clientId, open: isOpen(t) })), [tickets]);
  const pastIntake = useMemo(() => tickets.map((t) => ({ number: t.number, title: t.title, clientId: t.clientId, open: isOpen(t), resolution: t.resolution, client: t.client })), [tickets]);
  const recent = useMemo(() => [...new Set([...tickets].sort((a, b) => b.number - a.number).map((t) => t.clientId).filter((x): x is string => Boolean(x)))].slice(0, 6), [tickets]);
  const symptomText = symptomLabels.join(" ");
  const similar = useMemo(() => (later.trim().length >= 12 || symptomText ? similarTickets(pastIntake, `${title} ${later} ${symptomText}`, where.clientId, 4) : []), [pastIntake, title, later, symptomText, where.clientId]);
  const openOne = clientName ? openDuplicate(pastSuggest, { title: title || titleFromNotes(later), clientId: where.clientId, client: clientName }) : null;
  const duplicate = openOne && clientName ? { number: openOne.number, title: openOne.title, client: clientName } : null;
  const idOf = (n: number) => tickets.find((t) => t.number === n)?.id;

  /* ── Priority and the SLA it starts ── */
  const matrixLevel = urgency ? priorityFrom(impact ?? "one", urgency) : null;
  const guess = useMemo(() => guessPriority(pastSuggest, { title, category }), [pastSuggest, title, category]);
  const priority: Level = priorityMine ?? matrixLevel ?? guess?.level ?? "medium";
  const priorityBy: PriorityBy = priorityMine ? "you" : matrixLevel ? "matrix" : guess ? "guess" : "default";
  const look = PRIORITY[priority];
  const priorityWhy = priorityMine
    ? "Set by you."
    : matrixLevel
      ? `${impact ? impactLabel(impact) : "One person (until you say more)"} and ${urgencyLabel(urgency!).toLowerCase()} make it ${PRIORITY[matrixLevel].label}.`
      : guess
        ? `A first guess (${guess.why}) until you say how bad it is.`
        : "Medium until you say how bad it is.";
  const contractSla = client?.terms?.slaMinutes[priority];
  const slaMinutes = contractSla ?? setup?.minutes[priority] ?? DEFAULT_SLA[priority];
  const dueText = dueClock.format(new Date(now + slaMinutes * 60000));

  /* ── The marks in the notes (read from the notes as they are, so they always line up) ── */
  const noteMarks = markNotes(desk, notes, { client: client?.name ?? null, contact: contact?.name ?? null, site: site?.name ?? null, asset: asset?.name ?? null });
  const markColors: MarkColors = {
    client: { line: client ? kitFor(client.id).bg : hue, name: "client" },
    contact: { line: "#7a4fb0", name: "who called" },
    site: { line: "#3d6f9e", name: "site" },
    asset: { line: "#0f6e6e", name: "equipment" },
    symptom: { line: hue, name: "what's wrong" },
    urgency: { line: "#b4461f", name: "how bad" },
    impact: { line: "#2f5d8a", name: "who's affected" },
    since: { line: "#5b3a73", name: "since when" },
  };

  /* ── Snag AI ── */
  const answered = Object.entries(answers)
    .filter(([, a]) => a.trim())
    .map(([q, a]) => ({ q, a: a.trim() }));
  const answersKey = answered.map((x) => `${x.q}=${x.a}`).join("|");
  const payload = (): AiPayload => ({
    desk: desk ?? "support",
    notes,
    symptoms: symptomLabels,
    impact,
    urgency,
    since,
    category,
    priority,
    slaMinutes,
    clientId: where.clientId,
    siteId: where.siteId,
    contactId: where.contactId,
    assetId: where.assetId,
    newClient: where.clientId ? "" : where.newClient,
    similar: similar.map((t) => t.number),
    answers: answered,
  });
  const assistKey = `${desk}|${later.trim()}|${symOn.join(",")}|${where.clientId ?? ""}|${where.assetId ?? ""}`;
  const assist = useAssist(orgId, assistKey, Boolean(desk) && later.trim().length >= 12, payload, (r) => {
    setReads(r);
    if (!aiWriteup) setAiTitle(r.title);
  });
  const draft = useDraft(orgId);
  const aiOff = assist === "off" || draft.off;
  const canWrite = Boolean(desk) && (notes.trim().length >= 4 || symptomLabels.length > 0);

  const runDraft = async (style: "normal" | "shorter" | "fuller") => {
    const before: Snapshot = { aiTitle, titleMine, writeup, aiWriteup, estimate };
    const current = title.trim() || !blankWriteup(writeup) ? { title, writeup } : null;
    const r = await draft.write(payload(), style, current);
    if (!r) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setHistory((h) => [...h.slice(-9), before]);
    setAiTitle(r.title);
    setTitleMine(undefined);
    setWriteup(r.writeup);
    setAiWriteup(r.writeup);
    setEstimate(r.estimateMin);
    setReads(r);
    setRevealKey((k) => k + 1);
    setStamp({ words: words(notes), priority, clientId: where.clientId, answers: answersKey });
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setAiTitle(last.aiTitle);
    setTitleMine(last.titleMine);
    setWriteup(last.writeup);
    setAiWriteup(last.aiWriteup);
    setEstimate(last.estimate);
  };
  const stale = (() => {
    if (!stamp) return null;
    if (stamp.answers !== answersKey) return "You've got answers from the caller";
    const nowWords = new Set(words(notes));
    const was = new Set(stamp.words);
    const changed = [...nowWords].filter((w) => !was.has(w)).length + [...was].filter((w) => !nowWords.has(w)).length;
    if (changed >= 3) return "You've added to the notes";
    if (stamp.priority !== priority) return "The priority changed";
    if (stamp.clientId !== where.clientId) return "The client changed";
    return null;
  })();
  const autoDrafted = useRef(false);

  /* ── Questions for the caller: the answered ones stay, Snag AI's newest fill up to four ── */
  const questions = [...new Set([...answered.map((x) => x.q), ...(reads?.ask ?? [])])].slice(0, 4);

  /* ── The desk ── */
  const openByDesk = useMemo(() => {
    const n: Record<Desk, number> = { support: 0, field: 0, dev: 0 };
    for (const t of tickets) if (isOpen(t)) n[t.desk]++;
    return n;
  }, [tickets]);
  const deskHint = desk && reads?.desk && reads.desk !== desk && hideDeskHint !== reads.desk ? reads.desk : null;

  const suggested = isAdmin && desk ? suggestedFor(desk, people, load) : null;

  /* ── What Snag AI noticed ── */
  const insights: Insight[] = [];
  if (deskHint) insights.push({ key: `desk-${deskHint}`, tone: "ai", say: `This reads like a ${DESK_LOOK[deskHint].label} job.`, action: { label: `Switch to ${DESK_LOOK[deskHint].label}`, onPress: () => (setDesk(deskHint), setHideDeskHint(deskHint)) } });
  if (whereBy === "spotted" && client && spottedWhere) insights.push({ key: `client-${client.id}`, tone: "ai", say: `Spotted ${client.name}${site ? `, ${site.name}` : ""}.`, more: `From ${spottedWhere.why} in the notes.`, action: { label: "Not them", onPress: () => setWhereMine(NO_WHERE) } });
  if (matrixLevel && !priorityMine && (impactBy === "spotted" || impactBy === "ai" || urgencyBy === "spotted" || urgencyBy === "ai"))
    insights.push({ key: `prio-${priority}`, tone: "ai", say: `Sounds ${look.label.toLowerCase()}: ${impact ? impactLabel(impact).toLowerCase() : "one person"}, ${urgencyLabel(urgency!).toLowerCase()}.` });
  if (duplicate) {
    const id = idOf(duplicate.number);
    insights.push({ key: `dup-${duplicate.number}`, tone: "warn", say: `SNG-${duplicate.number} is already open for ${duplicate.client}.`, more: `“${duplicate.title}”. Maybe add an update there instead.`, action: id ? { label: "Open it", onPress: () => router.push({ pathname: "/ticket/[id]", params: { id } }) } : undefined });
  }
  if (asset && asset.health !== "ok") insights.push({ key: `asset-${asset.id}`, tone: "warn", say: `${asset.name} is already marked ${HEALTH[asset.health].label.toLowerCase()}.`, more: asset.lastServiceOn ? `Last serviced ${asset.lastServiceOn}.` : undefined });
  const others = similar.filter((t) => t.number !== duplicate?.number).slice(0, 3);
  if (others.length) insights.push({ key: `seen-${others.map((t) => t.number).join("-")}`, tone: "info", say: `Seen before: ${others.map((t) => `SNG-${t.number}`).join(", ")}.`, more: others.map((t) => `SNG-${t.number}: ${t.title}`).join("\n") });
  const fixed = similar.find((t) => t.resolution);
  if (fixed?.resolution) insights.push({ key: `fix-${fixed.number}`, tone: "good", say: `SNG-${fixed.number} was the same. I'll start from its fix.`, more: `Fixed: “${fixed.resolution}”` });
  if (client?.terms) {
    const m = client.terms.slaMinutes[priority];
    insights.push({ key: `terms-${client.id}-${priority}`, tone: "info", say: m ? `${client.name}'s contract: ${look.label} within ${minutesWords(m)}.` : `${client.name} has a contract.`, more: m ? undefined : "The workspace's SLA applies to this priority." });
  }
  if (desk === "field" && site?.access) insights.push({ key: `access-${site.id}`, tone: "info", say: `There's a note on getting in at ${site.name}.`, more: site.access });
  if (aiWriteup && estimate) insights.push({ key: `est-${estimate}-${slaMinutes}`, tone: estimate > slaMinutes ? "warn" : "good", say: `About ${minutesWords(estimate)} to fix, ${estimate > slaMinutes ? "longer than" : estimate > slaMinutes * 0.75 ? "tight against" : "inside"} the SLA.` });
  if (suggested && !team.length && desk) {
    const n = load.get(suggested.id) ?? 0;
    insights.push({
      key: `who-${suggested.id}`,
      tone: "ai",
      say: `${suggested.name.split(" ")[0]} fits the ${DESK_LOOK[desk].label} desk and has ${n ? `${n} open` : "nothing open"}.`,
      action: {
        label: "Put them on it",
        onPress: () => {
          setTeam([suggested.id]);
          setLead(suggested.id);
          land("team");
        },
      },
    });
  }

  /* ── How clear it is ── */
  const filledSteps = writeup.doing.filter((s) => s.trim()).length;
  const checks: { key: string; label: string; done: boolean; step: StepKey; weight: number }[] = [
    { key: "wrong", label: "What's wrong", done: symptomLabels.length > 0 || notes.trim().length >= 25, step: "wrong", weight: 18 },
    { key: "who", label: "Who's affected", done: impact !== null, step: "bad", weight: 8 },
    { key: "work", label: "Can they work", done: urgency !== null, step: "bad", weight: 10 },
    { key: "since", label: "Since when", done: since !== null, step: "bad", weight: 6 },
    { key: "where", label: "Who it's for", done: Boolean(where.clientId || where.newClient.trim()), step: "where", weight: 12 },
    { key: "title", label: "A clear title", done: title.trim().length >= 12, step: "writeup", weight: 10 },
    { key: "story", label: "What's happening", done: Boolean(writeup.wrong.trim() && writeup.happening.trim()), step: "writeup", weight: 12 },
    { key: "steps", label: "Steps to fix it", done: filledSteps >= 2, step: "writeup", weight: 12 },
    { key: "long", label: "How long", done: Boolean(writeup.howLong.trim()), step: "writeup", weight: 6 },
    { key: "team", label: "Who's on it", done: !isAdmin || team.length > 0, step: "team", weight: 6 },
  ];
  const score = checks.reduce((s, c) => s + (c.done ? c.weight : 0), 0);
  const stepDone: Record<StepKey, boolean> = {
    wrong: checks[0]!.done,
    bad: urgency !== null,
    where: checks[4]!.done,
    writeup: title.trim().length >= 3 && Boolean(writeup.wrong.trim()),
    team: Boolean(category) && (!isAdmin || team.length > 0),
    review: false,
  };
  const stepAuto: Record<StepKey, boolean> = {
    wrong: false,
    bad: (impactBy === "ai" || impactBy === "spotted" || urgencyBy === "ai" || urgencyBy === "spotted") && !visited.includes("bad"),
    where: whereBy === "spotted" && !visited.includes("where"),
    writeup: Boolean(aiWriteup) && !visited.includes("writeup"),
    team: (categoryBy === "ai" || categoryBy === "spotted") && !visited.includes("team"),
    review: false,
  };
  const status: AiStatusWord = aiOff ? "off" : draft.writing ? "writing" : assist === "reading" ? "reading" : assist === "error" ? "error" : notes.trim() ? "following" : "waiting";

  /* ── Moving between scenes ── */
  const go = (to: Scene) => {
    if (to === step) return;
    Keyboard.dismiss();
    setStep(to);
    if (to !== "desk") setVisited((v) => (v.includes(to) ? v : [...v, to]));
    if (to === "writeup" && !autoDrafted.current && !aiWriteup && blankWriteup(writeup) && titleMine === undefined && canWrite && notes.trim().length >= 12 && !aiOff && !draft.writing) {
      autoDrafted.current = true;
      void runDraft("normal");
    }
  };
  const at = orderOf(step);
  const canNext = step === "wrong" ? canWrite : true;
  const next = () => {
    if (step === "desk" || step === "review" || !canNext) return;
    go(STEPS[at + 1]!.key);
  };
  const back = () => {
    if (step === "desk") return;
    if (at === 0) return go("desk");
    go(STEPS[at - 1]!.key);
  };

  const dirty = Boolean(notes.trim() || titleMine || !blankWriteup(writeup) || photos.length || voices.length);
  const leave = () => {
    if (!dirty || finale) return goBack();
    Alert.alert("Leave this ticket?", "What you've typed so far won't be kept.", [
      { text: "Keep going", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => goBack() },
    ]);
  };
  // Android's back: a step back on the stage, then (asking first) out.
  const keys = useRef({ step, back, leave, finale: Boolean(finale), pending });
  useEffect(() => {
    keys.current = { step, back, leave, finale: Boolean(finale), pending };
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const k = keys.current;
      if (k.finale || k.pending) return true;
      if (k.step === "desk") {
        k.leave();
        return true;
      }
      k.back();
      return true;
    });
    return () => sub.remove();
  }, []);

  /* ── Values arriving from the words or Snag AI: their slot on the ticket card glows ── */
  const was = useRef({ client: null as string | null, priority: priority as Level, category: null as string | null, tags: [] as string[], mounted: false });
  useEffect(() => {
    const w = was.current;
    if (w.mounted) {
      const c = client?.id ?? null;
      if (c && c !== w.client && whereBy === "spotted") land("client");
      if (priority !== w.priority && (priorityBy === "matrix" || priorityBy === "guess") && step === "wrong") land("priority");
      if (category && category !== w.category && (categoryBy === "ai" || categoryBy === "spotted")) land("category");
      const autoTags = onPicks.filter((p) => p.by === "spotted" || p.by === "ai").map((p) => p.label);
      for (const t of autoTags) if (!w.tags.includes(t)) land("tags");
      w.tags = autoTags;
    } else w.tags = onPicks.filter((p) => p.by === "spotted" || p.by === "ai").map((p) => p.label);
    w.client = client?.id ?? null;
    w.priority = priority;
    w.category = category;
    w.mounted = true;
  });

  /* ── Logging it ── */
  const ready = Boolean(desk) && title.trim().length >= 3;
  const submit = async () => {
    if (!orgId || !desk || pending || !ready) return;
    setPending(true);
    setError(null);
    setStage("Logging…");
    const said = [notes.trim(), ...answered.map((x) => `${x.q} ${x.a}`)].filter(Boolean).join("\n");
    const r = await createTicket({ orgId, title: title.trim(), details: formatWriteup(writeup, said), desk, priority, category, where, team, lead, private: isPrivate, viewers });
    if ("error" in r) {
      setPending(false);
      setStage(null);
      setError(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const files = [...photos, ...voices];
    let failed = 0;
    for (const [i, f] of files.entries()) {
      setStage(`Adding ${f.kind === "photo" ? "photos" : "the voice note"} (${i + 1} of ${files.length})…`);
      if (await attachFile(orgId, r.id, f)) failed++;
    }
    const names = team.map((id) => byId.get(id)?.name.split(" ")[0]).filter((x): x is string => Boolean(x));
    const told = names.length ? `It's on ${names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ")}'s phone${names.length === 1 ? "" : "s"} now.` : "The admins have it now, to assign.";
    const note = [r.warning, failed ? `${failed} file${failed === 1 ? "" : "s"} didn't upload; add ${failed === 1 ? "it" : "them"} from the ticket.` : null].filter(Boolean).join(" ");
    setStage(null);
    setFinale({ number: r.number, id: r.id, told: note ? `${told} ${note}` : told });
  };

  /* ── The scenes ── */
  const scene = (s: Scene): ReactNode => {
    if (!desk || s === "desk") return null;
    if (s === "wrong") return <WrongStep orgId={orgId} desk={desk} notes={notes} onNotes={setNotes} marks={noteMarks} colors={markColors} status={assist} picks={picks} onToggle={toggle} />;
    if (s === "bad")
      return (
        <BadStep
          hue={hue}
          impact={impact}
          impactBy={impactBy}
          onImpact={(i) => {
            setImpactMine(i);
            if (i) land("priority");
          }}
          urgency={urgency}
          urgencyBy={urgencyBy}
          onUrgency={(u) => {
            setUrgencyMine(u);
            if (u) land("priority");
          }}
          since={since}
          sinceBy={sinceBy}
          onSince={setSinceMine}
          priority={priority}
          priorityBy={priorityBy}
          priorityWhy={priorityWhy}
          onPriority={setPriorityMine}
          slaMinutes={slaMinutes}
          theirSla={contractSla !== undefined}
          dueText={dueText}
        />
      );
    if (s === "where")
      return (
        <WhereStep
          hue={hue}
          isAdmin={isAdmin}
          clients={clients}
          recent={recent}
          value={where}
          onChange={(w) => {
            const changed = w.clientId !== where.clientId || w.newClient !== where.newClient;
            setWhereMine(w);
            const c = clients.find((x) => x.id === w.clientId);
            if (changed && (c || w.newClient)) land("client");
          }}
          spotted={whereBy === "spotted" && spottedWhere ? { why: spottedWhere.why, onNotThem: () => setWhereMine(NO_WHERE) } : null}
        />
      );
    if (s === "writeup")
      return (
        <WriteupStep
          hue={hue}
          title={title}
          titleBy={titleBy}
          onTitle={(v) => setTitleMine(v.trim() ? v : undefined)}
          writeup={writeup}
          onWriteup={setWriteup}
          writing={draft.writing}
          error={draft.error}
          aiOff={aiOff}
          canWrite={canWrite}
          onWrite={(style) => void runDraft(style)}
          canUndo={history.length > 0}
          onUndo={undo}
          revealKey={revealKey}
          estimateMin={estimate}
          slaMinutes={slaMinutes}
          stale={stale}
        />
      );
    if (s === "team")
      return (
        <TeamStep
          desk={desk}
          hue={hue}
          categories={categories}
          category={category}
          categoryBy={categoryBy}
          onCategory={(c) => {
            setCategoryMine(c);
            if (c) land("category");
          }}
          isAdmin={isAdmin}
          me={me}
          people={people}
          load={load}
          team={team}
          lead={lead}
          onTeam={(t, l) => {
            const added = t.find((id) => !team.includes(id));
            setTeam(t);
            setLead(l);
            if (added) land("team");
          }}
          isPrivate={isPrivate}
          viewers={viewers}
          onPrivacy={(p, v) => {
            setPrivate(p);
            setViewers(v);
          }}
        />
      );
    const missing: Missing[] = checks.filter((c) => !c.done && c.key !== "title").map((c) => ({ key: c.key, label: c.label, step: c.step }));
    const placeName = site?.name ?? (where.newSite.trim() || null);
    const callerName = contact?.name ?? (where.newContact.trim() || null);
    const lines: ReviewLine[] = [
      { key: "wrong", label: "What's wrong", step: "wrong", ok: stepDone.wrong, value: symptomLabels.length ? symptomLabels.join(" · ") : titleFromNotes(notes, 200) || "Nothing yet" },
      { key: "bad", label: "How bad", step: "bad", ok: stepDone.bad, value: `${look.label}, fix within ${duration(slaMinutes)}`, tone: look.tone, sub: [`Due ${dueText}`, impact && impactLabel(impact), urgency && urgencyLabel(urgency), since && sinceLabel(since)].filter(Boolean).join(" · ") },
      { key: "where", label: "Who it's for", step: "where", ok: stepDone.where, value: clientName ? [clientName, placeName, callerName && `${callerName} called`, asset?.name].filter(Boolean).join(" · ") : "No client" },
      {
        key: "writeup",
        label: "The write-up",
        step: "writeup",
        ok: stepDone.writeup,
        value: title.trim() || "No title yet",
        sub: blankWriteup(writeup) ? "Not written up: the notes go on the ticket as they are" : `What's wrong, what's happening, ${filledSteps} step${filledSteps === 1 ? "" : "s"}${writeup.howLong.trim() ? ", how long" : ""}`,
      },
      { key: "team", label: "Who's on it", step: "team", ok: stepDone.team, value: [category, team.length ? team.map((id) => byId.get(id)?.name ?? "Someone").join(", ") : isAdmin ? "Nobody yet" : "Left for an admin"].filter(Boolean).join(" · "), sub: isPrivate ? `Private · ${new Set([me, ...team, ...viewers]).size} can open it` : undefined },
    ];
    return <ReviewStep hue={hue} lines={lines} missing={missing} score={score} onJump={(st) => go(st as StepKey)} photos={photos} onPhotos={setPhotos} voices={voices} onVoices={setVoices} onError={setError} error={error} />;
  };

  const worldHue = step === "desk" ? color.forest700 : hue;
  const target = useRef<ComponentRef<typeof View> | null>(null);
  const onStage = step !== "desk" && desk;

  return (
    <View style={{ flex: 1, backgroundColor: "#0a211c" }}>
      <StatusBar style="light" />
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <StageWorld hue={worldHue} />
      </BlurTargetView>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top + 6 }}>
        {/* The top: the steps (or a close button), then the ticket building itself */}
        <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {onStage ? <Rail desk={desk} step={step} done={stepDone} auto={stepAuto} onJump={go} onDesk={() => go("desk")} /> : <View style={{ flex: 1 }} />}
            <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" }}>
              <Icon name="Close" size={18} color={color.paper} />
            </Pressable>
          </View>
          {onStage && !keyboard && (
            <LiveTicket
              desk={desk}
              title={title.trim()}
              titleBy={titleBy}
              tags={symptomLabels}
              client={clientName ? { id: client?.id ?? null, name: clientName } : null}
              place={site?.name ?? (where.newSite.trim() || null)}
              caller={contact?.name ?? (where.newContact.trim() || null)}
              priority={priority}
              slaMinutes={slaMinutes}
              theirSla={contractSla !== undefined}
              category={category}
              team={team.map((id) => byId.get(id)).filter((p): p is Person => Boolean(p))}
              score={score}
            />
          )}
        </View>

        {/* The scene */}
        <View style={{ flex: 1 }}>
          {step === "desk" || !desk ? (
            <Animated.View key="desk" entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)} style={{ flex: 1, paddingBottom: insets.bottom + 12 }}>
              <DeskPortals
                open={openByDesk}
                desks={desks}
                who={viewer?.firstName ?? "you"}
                onPick={(d) => {
                  setDesk(d);
                  setStep("wrong");
                }}
              />
            </Animated.View>
          ) : (
            <Animated.View key={step} entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)} style={{ flex: 1 }}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 18 }}>
                {scene(step)}
              </ScrollView>
            </Animated.View>
          )}
        </View>

        {onStage && (
          <View style={{ paddingHorizontal: 12, paddingBottom: keyboard ? 8 : insets.bottom + 10, gap: 8 }}>
            {!keyboard && (
              <View>
                <Narrator status={status} insights={insights} questions={questions} answers={answers} onAnswer={(q, a) => setAnswers((x) => ({ ...x, [q]: a }))} />
              </View>
            )}
            {/* The bottom bar: frosted glass over the lit stage */}
            <View style={{ borderRadius: 24, boxShadow: "0px 18px 36px -16px rgba(0,0,0,0.7)" }}>
              <Frost target={target} intensity={60} tint="dark" style={{ borderRadius: 24 }}>
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,33,28,0.35)", backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0) 60%)" }]} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8 }}>
                  <SmokeButton label={at === 0 ? "Desks" : "Back"} icon="ArrowRight" flip onPress={back} style={{ paddingHorizontal: 14 }} />
                  {step === "review" ? (
                    <View style={{ flex: 1 }}>
                      <GoButton hue={hue} label={pending ? (stage ?? "Logging…") : ready ? "Log ticket" : "Give it a title first (step 4)"} icon="Check" onPress={() => void submit()} disabled={!ready} busy={pending} />
                    </View>
                  ) : (
                    <GoButton hue={hue} label={canNext ? STEPS[at]!.next : "Say what's wrong"} onPress={next} disabled={!canNext} />
                  )}
                </View>
              </Frost>
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 24, borderWidth: 1, borderColor: "rgba(255,255,255,0.16)", boxShadow: "inset 0px 1px 0px 0px rgba(255,255,255,0.18)" }]} />
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      {finale && <Finale number={finale.number} told={finale.told} onDone={() => router.replace({ pathname: "/ticket/[id]", params: { id: finale.id } })} />}
    </View>
  );
}

/** The steps across the top: the desk, then six round nodes joined by a line that fills as you go. */
function Rail({ desk, step, done, auto, onJump, onDesk }: { desk: Desk; step: Scene; done: Record<StepKey, boolean>; auto: Record<StepKey, boolean>; onJump: (s: StepKey) => void; onDesk: () => void }) {
  const look = DESK_LOOK[desk];
  const at = orderOf(step);
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 4, padding: 4, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
      <Pressable onPress={onDesk} accessibilityRole="button" accessibilityLabel={`${look.label} desk. Change the desk.`} style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 32, paddingHorizontal: 9, borderRadius: 12, backgroundColor: look.hue, boxShadow: `0px 6px 14px -6px ${look.hue}` }}>
        <Icon name={look.icon} size={14} color={color.paper} strokeWidth={2} />
        <Text style={{ fontFamily: font.uiBold, fontSize: 12.5, color: color.paper }}>{look.label}</Text>
      </Pressable>
      {STEPS.map((s, i) => {
        const current = s.key === step;
        const ok = done[s.key] && !current;
        return (
          <View key={s.key} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1, height: 2, marginHorizontal: 2, borderRadius: 1, backgroundColor: i <= at ? "rgba(255,253,249,0.75)" : "rgba(255,253,249,0.15)" }} />
            <Pressable
              onPress={() => onJump(s.key)}
              accessibilityRole="button"
              accessibilityLabel={`Step ${i + 1}: ${s.label}${ok ? ", done" : ""}`}
              accessibilityState={{ selected: current }}
              hitSlop={6}
              style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: current ? color.paper : ok ? look.hue : "rgba(255,255,255,0.1)", boxShadow: current ? `0px 0px 0px 3px ${tint(look.hue, 0.6)}, 0px 0px 14px 2px ${look.hue}` : undefined }}
            >
              {ok ? <Icon name="Check" size={13} color={color.paper} strokeWidth={2.6} /> : <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: current ? color.ink : color.onDark2 }}>{i + 1}</Text>}
              {auto[s.key] && !current && <View style={{ position: "absolute", top: -2, right: -2, width: 9, height: 9, borderRadius: 3, backgroundColor: AI_LIME, borderWidth: 1.5, borderColor: "#0f2e27" }} />}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
