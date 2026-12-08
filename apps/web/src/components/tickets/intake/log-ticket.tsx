"use client";

import { useRouter } from "next/navigation";
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { logTicket } from "@/app/actions/tickets";
import { compressImage } from "@/components/chat/media";
import { IconArrowRight, IconCheck } from "@/components/icons";
import { useClock, useLive, usePeople } from "@/components/live/live-data";
import { PRIORITY_LOOK } from "@/components/tickets/priority-picker";
import { cn } from "@/lib/cn";
import { HEALTH, primaryContact, type ClientRecord } from "@/lib/client-types";
import { kitFor } from "@/lib/kits";
import { useReducedMotion } from "@/lib/motion";
import { createClient } from "@/lib/supabase/client";
import { guessPriority, openDuplicate, type PastTicket } from "@/lib/ticket-suggest";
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
  type Desk,
  type Impact,
  type Level,
  type MarkKind,
  type Since,
  type TicketAssist,
  type Urgency,
  type Writeup,
} from "@/lib/ticket-intake";
import { AI_HUE, GoButton, type By } from "./bits";
import { DESK_LOOK, DeskFlood, DeskPortals } from "./desks";
import { flyToId, shockwave } from "./fx";
import { LiveCard } from "./live-card";
import { Narrator, type AiStatusWord, type Insight } from "./narrator";
import { StageShell, type StageVariant } from "./stage";
import { BadStep, type PriorityBy } from "./step-bad";
import { Finale, ReviewStep, type Missing, type Photo, type ReviewLine, type Voice } from "./step-review";
import { TeamStep, useSuggested } from "./step-team";
import { NO_WHERE, WhereStep, whereLabel, type Where } from "./step-where";
import { WrongStep, type MarkColors, type Pick } from "./step-wrong";
import { blankWriteup, WriteupStep } from "./step-writeup";
import { useAssist, useDraft, type AiPayload } from "./use-ticket-ai";

/*
 * Logging a ticket, on stage (2026-12-05; the client asked for something
 * cinematic). After BMC Remedy's incident form, made ours with Snag AI:
 *
 *   the stage comes up over whatever you were on, blurred ·
 *   which desk? (portals) · the desk floods the screen and takes you in ·
 *   1 what's wrong (marked as you type, or spoken) · 2 how bad (impact ×
 *   urgency → priority → SLA) · 3 who it's for (spotted from the words) ·
 *   4 the write-up (Snag AI drafts it as you arrive) · 5 who's on it ·
 *   6 log it, and the finale.
 *
 * Beside the steps, the ticket builds itself on a holographic card, and
 * values fly into it from wherever they came from (a highlighted word, a
 * card you picked, Snag AI). Snag AI narrates what it noticed.
 *
 * Every value is either yours (set by hand, never overwritten) or filled
 * in (from the words, Snag AI's read or the records), and marked so.
 * Filled-in values follow the notes as they change; yours stay put.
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
type Where_ = StepKey | "desk";

const DEFAULT_SLA: Record<Level, number> = { immediate: 60, urgent: 240, high: 480, medium: 1440, low: 4320 };
const dueWords = (nowMs: number, m: number) => new Date(nowMs + m * 60000).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", hour: "2-digit", minute: "2-digit" });
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const orderOf = (s: Where_) => (s === "desk" ? -1 : STEPS.findIndex((x) => x.key === s));

type Snapshot = { aiTitle: string | null; titleMine: string | undefined; writeup: Writeup; aiWriteup: Writeup | null; estimate: number | null };
type Stamp = { words: string[]; priority: Level; clientId: string | null; answers: string };

export function LogTicket({
  variant,
  me,
  orgId,
  isAdmin,
  admins = [],
  categories,
  sla,
  clients,
  startClient,
  startDesk,
  desks = ["support", "field", "dev"],
}: {
  variant: StageVariant;
  me: string;
  orgId: string;
  isAdmin: boolean;
  admins?: string[];
  categories: string[];
  sla: Partial<Record<Level, number>>;
  clients: ClientRecord[];
  startClient?: string;
  startDesk?: Desk;
  /** The desks this workspace uses (Settings → Features). */
  desks?: Desk[];
}) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const { tickets } = useLive();
  const people = usePeople();
  const nowMs = useClock(30_000);

  /* ── Where we are on the stage ── */
  const [step, setStep] = useState<Where_>(startDesk ? "wrong" : "desk");
  const [leaving, setLeaving] = useState<{ step: Where_; dir: 1 | -1 } | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const [visited, setVisited] = useState<StepKey[]>(["wrong"]);
  const [hoverDesk, setHoverDesk] = useState<Desk | null>(null);
  const [flood, setFlood] = useState<{ desk: Desk; from: DOMRect | null } | null>(startDesk ? { desk: startDesk, from: null } : null);
  const [finale, setFinale] = useState<{ number: number; from: DOMRect | null; told: string; href: string } | null>(null);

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
  const [whereMine, setWhereMine] = useState<Where | undefined>(() => {
    const c = clients.find((x) => x.id === startClient && !x.archived);
    return c ? { ...NO_WHERE, clientId: c.id, siteId: c.sites.length === 1 ? c.sites[0]!.id : null, contactId: primaryContact(c)?.id ?? null } : undefined;
  });
  const [titleMine, setTitleMine] = useState<string | undefined>(undefined);
  const [writeup, setWriteup] = useState<Writeup>(EMPTY_WRITEUP);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [team, setTeam] = useState<string[]>([]);
  const [lead, setLead] = useState<string | null>(null);
  const [isPrivate, setPrivate] = useState(false);
  const [viewers, setViewers] = useState<string[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [voice, setVoice] = useState<Voice | null>(null);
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
  const [pending, start] = useTransition();

  // The heavier reading (every client, every past ticket) follows the typing a beat behind.
  const later = useDeferredValue(notes);

  /* ── Reading the words ── */
  const spotted = useMemo(() => (desk ? spot(desk, later) : { symptoms: [], impact: null, urgency: null, since: null }), [desk, later]);
  const spottedWhere = useMemo(() => spotWhere(later, clients, desk), [later, clients, desk]);
  const where: Where = whereMine ?? (spottedWhere ? { ...NO_WHERE, clientId: spottedWhere.clientId, siteId: spottedWhere.siteId, contactId: spottedWhere.contactId, assetId: spottedWhere.assetId } : NO_WHERE);
  const whereBy: By = whereMine ? "you" : spottedWhere ? "spotted" : null;
  const client = clients.find((c) => c.id === where.clientId) ?? null;
  const site = client?.sites.find((s) => s.id === where.siteId) ?? null;
  const contact = client?.contacts.find((k) => k.id === where.contactId) ?? null;
  const asset = site?.assets.find((a) => a.id === where.assetId) ?? null;
  const clientName = client?.name ?? (where.newClient.trim() || null);
  const hue = desk ? DESK_LOOK[desk].hue : "#1a4f43";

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

  const toggle = (key: string, el: HTMLButtonElement) => {
    const p = picks.find((x) => x.key === key);
    if (!p) return;
    if (p.on) {
      setSymOn((s) => s.filter((k) => k !== key));
      setSymOff((s) => (s.includes(key) ? s : [...s, key]));
    } else {
      setSymOff((s) => s.filter((k) => k !== key));
      setSymOn((s) => [...s, key]);
      flyToId(el, "live-tags", p.label, hue);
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
  const pastSuggest = useMemo<PastTicket[]>(
    () =>
      tickets
        .filter((t) => t.number)
        .map((t) => ({ number: t.number!, title: t.title, desk: t.desk, priority: t.level ?? "medium", category: t.category ?? null, client: t.client ?? null, clientId: t.clientId ?? null, open: t.status !== "done" && !t.closedAt })),
    [tickets],
  );
  const pastIntake = useMemo(
    () => tickets.filter((t) => t.number).map((t) => ({ number: t.number!, title: t.title, clientId: t.clientId ?? null, open: t.status !== "done" && !t.closedAt, resolution: t.resolution ?? null, client: t.client ?? null })),
    [tickets],
  );
  const recent = useMemo(() => [...new Set([...tickets].sort((a, b) => (b.number ?? 0) - (a.number ?? 0)).map((t) => t.clientId).filter((x): x is string => Boolean(x)))].slice(0, 6), [tickets]);
  const symptomText = symptomLabels.join(" ");
  const similar = useMemo(() => (later.trim().length >= 12 || symptomText ? similarTickets(pastIntake, `${title} ${later} ${symptomText}`, where.clientId, 4) : []), [pastIntake, title, later, symptomText, where.clientId]);
  // Cheap: only this client's open tickets are compared.
  const openOne = clientName ? openDuplicate(pastSuggest, { title: title || titleFromNotes(later), clientId: where.clientId, client: clientName }) : null;
  const duplicate = openOne && clientName ? { number: openOne.number, title: openOne.title, client: clientName } : null;

  /* ── Priority and the SLA it starts ── */
  const matrixLevel = urgency ? priorityFrom(impact ?? "one", urgency) : null;
  const guess = useMemo(() => guessPriority(pastSuggest, { title, category }), [pastSuggest, title, category]);
  const priority: Level = priorityMine ?? matrixLevel ?? guess?.level ?? "medium";
  const priorityBy: PriorityBy = priorityMine ? "you" : matrixLevel ? "matrix" : guess ? "guess" : "default";
  const priorityWhy = priorityMine
    ? "Set by you."
    : matrixLevel
      ? `${impact ? impactLabel(impact) : "One person (until you say more)"} and ${urgencyLabel(urgency!).toLowerCase()} make it ${PRIORITY_LOOK[matrixLevel].label}.`
      : guess
        ? `A first guess (${guess.why}) until you say how bad it is.`
        : "Medium until you say how bad it is.";
  const contractSla = client?.terms?.slaMinutes[priority];
  const slaMinutes = contractSla ?? sla[priority] ?? DEFAULT_SLA[priority];
  const dueText = dueWords(nowMs, slaMinutes);

  /* ── The marks under the notes ── */
  const noteMarks = useMemo(() => markNotes(desk, later, { client: client?.name ?? null, contact: contact?.name ?? null, site: site?.name ?? null, asset: asset?.name ?? null }), [desk, later, client?.name, contact?.name, site?.name, asset?.name]);
  const markColors: MarkColors = {
    client: { line: client ? kitFor(client.id).bg : hue, tint: `color-mix(in oklab, ${client ? kitFor(client.id).bg : hue} 22%, transparent)`, name: "client" },
    contact: { line: hue, tint: `color-mix(in oklab, ${hue} 18%, transparent)`, name: "who called" },
    site: { line: hue, tint: `color-mix(in oklab, ${hue} 18%, transparent)`, name: "site" },
    asset: { line: "#0f6e6e", tint: "rgb(15 110 110 / 0.18)", name: "equipment" },
    symptom: { line: hue, tint: `color-mix(in oklab, ${hue} 22%, transparent)`, name: "what's wrong" },
    urgency: { line: "#b4461f", tint: "rgb(180 70 31 / 0.16)", name: "how bad" },
    impact: { line: "#2f5d8a", tint: "rgb(47 93 138 / 0.16)", name: "who's affected" },
    since: { line: "#5b3a73", tint: "rgb(91 58 115 / 0.16)", name: "since when" },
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
  const assist = useAssist(assistKey, Boolean(desk) && later.trim().length >= 12, payload, (r) => {
    setReads(r);
    if (!aiWriteup) setAiTitle(r.title);
  });
  const draft = useDraft();
  const aiOff = assist === "off" || draft.off;
  const canWrite = Boolean(desk) && (notes.trim().length >= 4 || symptomLabels.length > 0);

  const runDraft = async (style: "normal" | "shorter" | "fuller") => {
    const before: Snapshot = { aiTitle, titleMine, writeup, aiWriteup, estimate };
    const current = title.trim() || !blankWriteup(writeup) ? { title, writeup } : null;
    const r = await draft.write(payload(), style, current);
    if (!r) return;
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
    const now = new Set(words(notes));
    const was = new Set(stamp.words);
    const changed = [...now].filter((w) => !was.has(w)).length + [...was].filter((w) => !now.has(w)).length;
    if (changed >= 3) return "You've added to the notes";
    if (stamp.priority !== priority) return "The priority changed";
    if (stamp.clientId !== where.clientId) return "The client changed";
    return null;
  })();
  // Arriving at the write-up with nothing written yet: Snag AI starts writing, once.
  const autoDrafted = useRef(false);

  /* ── Questions for the caller: the ones answered stay, Snag AI's newest fill up to four ── */
  const questions = [...new Set([...answered.map((x) => x.q), ...(reads?.ask ?? [])])].slice(0, 4);

  /* ── The desk ── */
  const openByDesk = useMemo(() => {
    const n: Record<Desk, number> = { support: 0, field: 0, dev: 0 };
    for (const t of tickets) if (t.status !== "done" && !t.closedAt) n[t.desk]++;
    return n;
  }, [tickets]);
  const deskHint = desk && reads?.desk && reads.desk !== desk && hideDeskHint !== reads.desk ? reads.desk : null;
  const switchDesk = (d: Desk) => {
    setDesk(d);
    setHideDeskHint(d);
  };

  /* ── Who's suggested (admins) ── */
  const { suggested, load } = useSuggested(desk ?? "support");
  const suggestedPerson = suggested ? people[suggested] : undefined;

  /* ── What Snag AI noticed ── */
  const insights: Insight[] = [];
  if (deskHint) insights.push({ key: `desk-${deskHint}`, tone: "ai", say: `This reads like a ${DESK_LOOK[deskHint].label} job.`, text: <>This reads like a <b>{DESK_LOOK[deskHint].label}</b> job.</>, action: { label: "Switch", onClick: () => switchDesk(deskHint) } });
  if (whereBy === "spotted" && client && spottedWhere)
    insights.push({
      key: `client-${client.id}`,
      tone: "ai",
      say: `Spotted ${client.name}${site ? `, ${site.name}` : ""}.`,
      text: (
        <>
          Spotted <b>{client.name}</b>
          {site ? ` · ${site.name}` : ""} from {spottedWhere.why}.
        </>
      ),
      action: { label: "Not them", onClick: () => setWhereMine(NO_WHERE) },
    });
  if (matrixLevel && !priorityMine && (impactBy === "spotted" || impactBy === "ai" || urgencyBy === "spotted" || urgencyBy === "ai"))
    insights.push({ key: `prio-${priority}`, tone: "ai", say: `Sounds ${PRIORITY_LOOK[priority].label.toLowerCase()}: ${impact ? impactLabel(impact).toLowerCase() : "one person"}, ${urgencyLabel(urgency!).toLowerCase()}.`, text: <>Sounds <b>{PRIORITY_LOOK[priority].label}</b>: {impact ? impactLabel(impact).toLowerCase() : "one person"}, {urgencyLabel(urgency!).toLowerCase()}.</> });
  if (duplicate) insights.push({ key: `dup-${duplicate.number}`, tone: "warn", say: `SNG-${duplicate.number} is already open for ${duplicate.client}.`, text: <>SNG-{duplicate.number} is already open for {duplicate.client}.</>, action: { label: "Open it", href: `/tickets?ticket=SNG-${duplicate.number}` } });
  if (asset && asset.health !== "ok")
    insights.push({
      key: `asset-${asset.id}`,
      tone: "warn",
      say: `${asset.name} is already marked ${HEALTH[asset.health].label.toLowerCase()}.`,
      text: (
        <>
          {asset.name} is already on record as <b>{HEALTH[asset.health].label.toLowerCase()}</b>
          {asset.lastServiceOn ? `, last serviced ${asset.lastServiceOn}` : ""}.
        </>
      ),
    });
  const others = similar.filter((t) => t.number !== duplicate?.number).slice(0, 3);
  if (others.length)
    insights.push({
      key: `seen-${others.map((t) => t.number).join("-")}`,
      tone: "info",
      say: `Seen before: ${others.map((t) => `SNG-${t.number}`).join(", ")}.`,
      text: (
        <>
          Seen before:{" "}
          {others.map((t, i) => (
            <Fragment key={t.number}>
              {i > 0 && ", "}
              <a href={`/tickets?ticket=SNG-${t.number}`} target="_blank" rel="noreferrer" className="font-semibold text-paper underline decoration-paper/30 underline-offset-2 hover:decoration-paper" title={t.title}>
                SNG-{t.number}
              </a>
              <span className="text-on-dark/60"> {clip(t.title, 40)}</span>
            </Fragment>
          ))}
        </>
      ),
    });
  const fixed = similar.find((t) => t.resolution);
  if (fixed?.resolution) insights.push({ key: `fix-${fixed.number}`, tone: "good", say: `SNG-${fixed.number} was the same. I'll start from its fix.`, text: <>SNG-{fixed.number} was the same, fixed: &ldquo;{clip(fixed.resolution, 90)}&rdquo;. Snag AI starts from that.</> });
  if (client?.terms) {
    const m = client.terms.slaMinutes[priority];
    insights.push({
      key: `terms-${client.id}-${priority}`,
      tone: "info",
      say: m ? `${client.name}'s contract: ${PRIORITY_LOOK[priority].label} within ${minutesWords(m)}.` : `${client.name} has a contract.`,
      text: m ? (
        <>
          {client.name}&rsquo;s contract: {PRIORITY_LOOK[priority].label} within <b>{minutesWords(m)}</b>.
        </>
      ) : (
        <>{client.name} has a contract; the workspace SLA applies to this priority.</>
      ),
    });
  }
  if (desk === "field" && site?.access) insights.push({ key: `access-${site.id}`, tone: "info", say: `Getting in at ${site.name}: ${clip(site.access, 80)}`, text: <>Getting in at {site.name}: {clip(site.access, 120)}</> });
  if (aiWriteup && estimate) insights.push({ key: `est-${estimate}-${slaMinutes}`, tone: estimate > slaMinutes ? "warn" : "good", say: `About ${minutesWords(estimate)} to fix, ${estimate > slaMinutes ? "longer than" : estimate > slaMinutes * 0.75 ? "tight against" : "inside"} the SLA.`, text: <>About <b>{minutesWords(estimate)}</b> to fix: {estimate > slaMinutes ? "longer than the SLA" : estimate > slaMinutes * 0.75 ? "tight against the SLA" : "inside the SLA"}.</> });
  if (isAdmin && suggestedPerson && !team.length && desk)
    insights.push({
      key: `who-${suggestedPerson.id}`,
      tone: "ai",
      say: `${suggestedPerson.name} fits the ${DESK_LOOK[desk].label} desk and has ${load.get(suggestedPerson.id) ? `${load.get(suggestedPerson.id)} open` : "nothing open"}.`,
      text: (
        <>
          <b>{suggestedPerson.name}</b> fits the {DESK_LOOK[desk].label} desk and has {load.get(suggestedPerson.id) ? `${load.get(suggestedPerson.id)} open` : "nothing open"}.
        </>
      ),
      action: {
        label: "Put them on it",
        onClick: () => {
          setTeam([suggestedPerson.id]);
          setLead(suggestedPerson.id);
          flyToId(document.getElementById("narrator-avatar"), "live-team", suggestedPerson.name, kitFor(suggestedPerson.id).bg);
        },
      },
    });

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

  const railStatus: AiStatusWord = aiOff ? "off" : draft.writing ? "writing" : assist === "reading" ? "reading" : assist === "error" ? "error" : notes.trim() ? "following" : "waiting";

  /* ── Moving between scenes ── */
  const go = (to: Where_) => {
    if (to === step) return;
    const d = orderOf(to) > orderOf(step) ? 1 : -1;
    setLeaving(step === "desk" || to === "desk" ? null : { step, dir: d });
    setDir(d);
    setStep(to);
    if (to !== "desk") setVisited((v) => (v.includes(to) ? v : [...v, to]));
    document.getElementById("stage-body")?.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    window.setTimeout(() => setLeaving(null), 400);
    window.setTimeout(() => document.getElementById("step-title")?.focus({ preventScroll: true }), 80);
    if (to === "writeup" && !autoDrafted.current && !aiWriteup && blankWriteup(writeup) && titleMine === undefined && canWrite && notes.trim().length >= 12 && !aiOff && !draft.writing) {
      autoDrafted.current = true;
      void runDraft("normal");
    }
  };
  const at = orderOf(step);
  const canNext = step === "wrong" ? canWrite : true;
  const next = () => {
    if (step === "desk" || step === "review") return;
    if (!canNext) return;
    go(STEPS[at + 1]!.key);
  };
  const back = () => {
    if (step === "desk") return;
    if (at === 0) return go("desk");
    go(STEPS[at - 1]!.key);
  };

  /* ── Values arriving: they fly into the ticket card from wherever they came from ── */
  const was = useRef({ client: null as string | null, priority: priority as Level, category: null as string | null, tags: [] as string[], mounted: false });
  useEffect(() => {
    const w = was.current;
    const from = (kind: MarkKind, label?: string) =>
      document.querySelector(label ? `.notes-mirror mark[data-hl="${kind}"][data-label="${CSS.escape(label)}"]` : `.notes-mirror mark[data-hl="${kind}"]`) ?? document.getElementById("narrator-avatar");
    if (w.mounted) {
      const c = client?.id ?? null;
      if (c && c !== w.client && whereBy === "spotted") flyToId(from("client"), "live-client", client!.name, kitFor(c).bg);
      if (priority !== w.priority) {
        shockwave(document.getElementById("live-priority"), PRIORITY_LOOK[priority].tone, 2.2);
        if (priorityBy === "matrix" && (urgencyBy === "spotted" || urgencyBy === "ai") && step === "wrong") flyToId(from("urgency"), "live-priority", PRIORITY_LOOK[priority].label, PRIORITY_LOOK[priority].tone);
      }
      if (category && category !== w.category && (categoryBy === "ai" || categoryBy === "spotted")) flyToId(document.getElementById("narrator-avatar"), "live-category", category, AI_HUE);
      const autoTags = onPicks.filter((p) => p.by === "spotted" || p.by === "ai").map((p) => p.label);
      for (const t of autoTags) if (!w.tags.includes(t)) flyToId(from("symptom", t), "live-tags", t, hue);
      w.tags = autoTags;
    } else w.tags = onPicks.filter((p) => p.by === "spotted" || p.by === "ai").map((p) => p.label);
    w.client = client?.id ?? null;
    w.priority = priority;
    w.category = category;
    w.mounted = true;
  });

  // An Immediate priority flashes the edges of the screen red, each time it's reached.
  const [hot, setHot] = useState({ was: priority, n: 0 });
  if (hot.was !== priority) setHot({ was: priority, n: priority === "immediate" ? hot.n + 1 : hot.n });

  /* ── Logging it ── */
  const ready = Boolean(desk) && title.trim().length >= 3;
  const submit = (button?: HTMLElement | null) =>
    start(async () => {
      setError(null);
      setStage("Logging…");
      const said = [notes.trim(), ...answered.map((x) => `${x.q} ${x.a}`)].filter(Boolean).join("\n");
      const r = await logTicket({ desk, title: title.trim(), details: formatWriteup(writeup, said), category, priority, where, team, lead, private: isPrivate, viewers });
      if (!r.ok) {
        setStage(null);
        return setError(r.error);
      }
      // Photos and the voice note go into the ticket's private folder, then onto the ticket.
      const sb = createClient();
      const files: { kind: "photo" | "voice"; blob: Blob; type: string; ext: string; ms?: number }[] = [];
      for (const p of photos) {
        const f = await compressImage(p.file);
        files.push({ kind: "photo", blob: f, type: f.type, ext: f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg" });
      }
      if (voice) files.push({ kind: "voice", blob: voice.blob, type: voice.mime, ext: voice.mime.includes("mp4") ? "m4a" : "webm", ms: voice.ms });
      let failed = 0;
      for (const [i, f] of files.entries()) {
        setStage(`Adding ${f.kind === "photo" ? "photos" : "the voice note"} (${i + 1} of ${files.length})…`);
        const path = `${orgId}/${r.id}/${crypto.randomUUID()}.${f.ext}`;
        const up = await sb.storage.from("ticket-files").upload(path, f.blob, { contentType: f.type.split(";")[0], upsert: false });
        if (up.error) {
          failed++;
          continue;
        }
        const { error: rowError } = await sb.from("ticket_attachments").insert({ org_id: orgId, ticket_id: r.id, kind: f.kind, path, duration_ms: f.ms ?? null });
        if (rowError) failed++;
      }
      const note = [r.warning, failed ? `${failed} file${failed === 1 ? "" : "s"} didn't upload; add them from the ticket.` : null].filter(Boolean).join(" ");
      const names = team.map((id) => people[id]?.name.split(" ")[0]).filter(Boolean);
      const told = names.length ? `It's on ${names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ")}'s phone${names.length === 1 ? "" : "s"} now.` : "The admins have it now, to assign.";
      setStage(null);
      setFinale({ number: r.number, from: (button ?? document.getElementById("log-button"))?.getBoundingClientRect() ?? null, told, href: `/tickets?ticket=SNG-${r.number}${note ? `&note=${encodeURIComponent(note.slice(0, 200))}` : ""}` });
    });

  // Ctrl/⌘ + Enter moves on (logs it at the end); Alt + ← goes back.
  const keys = useRef({ next, back, submit, step, ready, pending });
  useEffect(() => {
    keys.current = { next, back, submit, step, ready, pending };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (k.step === "review") {
          if (k.ready && !k.pending) k.submit();
        } else k.next();
      } else if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        k.back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const dirty = Boolean(notes.trim() || titleMine || !blankWriteup(writeup) || photos.length || voice);
  const stageHue = step === "desk" ? (hoverDesk ? DESK_LOOK[hoverDesk].hue : "#1a4f43") : hue;

  /* ── The scenes ── */
  const scene = (s: Where_): ReactNode => {
    if (!desk || s === "desk") return null;
    if (s === "wrong")
      return (
        <WrongStep
          desk={desk}
          notes={notes}
          onNotes={setNotes}
          marks={noteMarks}
          colors={markColors}
          status={assist}
          picks={picks}
          onToggle={toggle}
        />
      );
    if (s === "bad")
      return (
        <BadStep
          hue={hue}
          impact={impact}
          impactBy={impactBy}
          onImpact={(i, el) => {
            setImpactMine(i);
            if (i && el) flyToId(el, "live-priority", impactLabel(i), hue);
          }}
          urgency={urgency}
          urgencyBy={urgencyBy}
          onUrgency={(u, el) => {
            setUrgencyMine(u);
            if (u && el) flyToId(el, "live-priority", urgencyLabel(u), hue);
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
          onChange={(w, el) => {
            const changedClient = w.clientId !== where.clientId || w.newClient !== where.newClient;
            setWhereMine(w);
            const c = clients.find((x) => x.id === w.clientId);
            if (el && changedClient && (c || w.newClient)) flyToId(el, "live-client", c?.name ?? w.newClient, c ? kitFor(c.id).bg : hue);
          }}
          spotted={whereBy === "spotted" && spottedWhere ? { why: spottedWhere.why, onNotThem: () => setWhereMine(NO_WHERE) } : null}
        />
      );
    if (s === "writeup")
      return (
        <WriteupStep
          title={title}
          titleBy={titleBy}
          onTitle={(v) => setTitleMine(v.trim() ? v : undefined)}
          writeup={writeup}
          aiWriteup={aiWriteup}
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
          onCategory={(c, el) => {
            setCategoryMine(c);
            if (c && el) flyToId(el, "live-category", c, hue);
          }}
          isAdmin={isAdmin}
          me={me}
          team={team}
          lead={lead}
          isPrivate={isPrivate}
          viewers={viewers}
          admins={admins}
          onPrivacy={(p, v) => {
            setPrivate(p);
            setViewers(v);
          }}
          onTeam={(t, l, el) => {
            const added = t.find((id) => !team.includes(id));
            setTeam(t);
            setLead(l);
            if (added && el) flyToId(el, "live-team", people[added]?.name ?? "On it", kitFor(added).bg);
          }}
        />
      );
    const missing: Missing[] = checks.filter((c) => !c.done && c.key !== "title").map((c) => ({ key: c.key, label: c.label, step: c.step }));
    const lines: ReviewLine[] = [
      { key: "wrong", label: "What's wrong", step: "wrong", ok: stepDone.wrong, value: symptomLabels.length ? symptomLabels.join(" · ") : notes.trim() ? clip(notes.trim(), 160) : <span className="text-ink-3">Nothing yet</span> },
      {
        key: "bad",
        label: "How bad",
        step: "bad",
        ok: stepDone.bad,
        value: (
          <>
            <b style={{ color: PRIORITY_LOOK[priority].tone }}>{PRIORITY_LOOK[priority].label}</b>, fix within {minutesWords(slaMinutes)} (due {dueText})
            <span className="block text-[13px] text-ink-3">{[impact && impactLabel(impact), urgency && urgencyLabel(urgency), since && sinceLabel(since)].filter(Boolean).join(" · ") || "Who's affected and whether they can work aren't set"}</span>
          </>
        ),
      },
      { key: "where", label: "Who it's for", step: "where", ok: stepDone.where, value: clientName ? [whereLabel(where, clients), contact?.name && `${contact.name} called`, asset?.name].filter(Boolean).join(" · ") : <span className="text-ink-3">No client</span> },
      {
        key: "writeup",
        label: "The write-up",
        step: "writeup",
        ok: stepDone.writeup,
        value: (
          <>
            <b className="font-display text-[17px] font-normal">{title.trim() || "No title yet"}</b>
            <span className="block text-[13px] text-ink-3">{blankWriteup(writeup) ? "Not written up: the notes go on the ticket as they are" : `What's wrong, what's happening, ${filledSteps} step${filledSteps === 1 ? "" : "s"}${writeup.howLong.trim() ? ", how long" : ""}`}</span>
          </>
        ),
      },
      { key: "team", label: "Who's on it", step: "team", ok: stepDone.team, value: [category, team.length ? team.map((id) => people[id]?.name ?? "Someone").join(", ") : isAdmin ? "Nobody yet" : "Left for an admin", isPrivate ? `Private · ${new Set([me, ...team, ...viewers]).size} can open it` : null].filter(Boolean).join(" · ") },
    ];
    return (
      <ReviewStep
        hue={hue}
        lines={lines}
        missing={missing}
        onJump={(st) => go(st as StepKey)}
        photos={photos}
        onPhotos={setPhotos}
        voice={voice}
        onVoice={setVoice}
        onError={setError}
        error={error}
      />
    );
  };

  const narratorProps = { status: railStatus, insights, questions, answers, onAnswer: (q: string, a: string) => setAnswers((x) => ({ ...x, [q]: a })) };

  return (
    <StageShell
      variant={variant}
      hue={stageHue}
      dirty={dirty}
      label="Log a ticket"
      top={step !== "desk" && desk ? <Rail desk={desk} step={step} done={stepDone} auto={stepAuto} onJump={go} onDesk={() => go("desk")} /> : undefined}
      footer={
        step !== "desk" && desk ? (
          <NavBar
            hue={hue}
            label={STEPS[at]?.next ?? ""}
            first={at === 0}
            canNext={canNext}
            hold={step === "wrong" && !canNext ? "Tell me what's wrong first." : step === "review" && !ready ? "Give it a title first (step 4)." : null}
            onBack={back}
            onNext={next}
            review={step === "review"}
            ready={ready}
            pending={pending}
            stage={stage}
            onLog={(el) => submit(el)}
          />
        ) : undefined
      }
      overlay={
        <>
          {step !== "desk" && desk && (
            <div className="fixed inset-x-3 bottom-[84px] z-40 lg:hidden">
              <Narrator {...narratorProps} compact />
            </div>
          )}
          {hot.n > 0 && <div key={hot.n} aria-hidden="true" className="vignette" style={{ "--v": "rgb(179 38 30 / 0.4)" } as CSSProperties} />}
          {flood && (
            <DeskFlood
              desk={flood.desk}
              from={flood.from}
              onCovered={() => {
                setDesk(flood.desk);
                setStep("wrong");
                setLeaving(null);
                setHoverDesk(null);
              }}
              onDone={() => setFlood(null)}
            />
          )}
          {finale && <Finale number={finale.number} from={finale.from} told={finale.told} onDone={() => router.push(finale.href)} />}
        </>
      }
    >
      {step === "desk" || !desk ? (
        <DeskPortals key="portals" onPick={(d, from) => setFlood({ desk: d, from })} onHover={setHoverDesk} open={openByDesk} desks={desks} />
      ) : (
        <div className="mx-auto grid w-full max-w-[1440px] gap-5 px-4 pt-1 pb-3 sm:px-8 lg:h-full lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_350px]">
          <div className="relative min-w-0 lg:min-h-0">
            <div key={step} className="step-enter lg:h-full" style={{ "--from": dir > 0 ? "48px" : "-48px" } as CSSProperties}>
              {scene(step)}
            </div>
            {leaving && (
              <div inert aria-hidden="true" className="step-leave pointer-events-none absolute inset-0" style={{ "--to": leaving.dir > 0 ? "-40px" : "40px" } as CSSProperties}>
                {scene(leaving.step)}
              </div>
            )}
          </div>
          <aside aria-label="The ticket so far" className="hidden min-h-0 flex-col gap-3 lg:flex [animation:rise_.8s_var(--ease-soft)_.2s_both]">
            <LiveCard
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
              dueText={dueText}
              category={category}
              team={team}
              score={score}
              big={step === "review"}
            />
            <div className="mt-auto">
              <Narrator {...narratorProps} />
            </div>
          </aside>
        </div>
      )}
    </StageShell>
  );
}

/** The bottom bar: back, the keys, and the button that moves on (or logs it). */
function NavBar({ hue, label, first, canNext, hold, onBack, onNext, review, ready, pending, stage, onLog }: { hue: string; label: string; first: boolean; canNext: boolean; hold: string | null; onBack: () => void; onNext: () => void; review: boolean; ready: boolean; pending: boolean; stage: string | null; onLog: (el: HTMLButtonElement) => void }) {
  return (
    <nav aria-label="Move between steps" className="mx-auto flex w-full max-w-[1440px] items-center gap-3 px-4 pt-2 pb-4 sm:px-8">
      <button type="button" onClick={onBack} className="glass-dark flex h-12 shrink-0 items-center gap-2 rounded-2xl px-5 text-[14px] font-semibold text-on-dark transition-[translate] hover:-translate-x-0.5">
        <IconArrowRight size={16} className="rotate-180" />
        {first ? "Desks" : "Back"}
      </button>
      <span className="hidden items-center gap-1.5 text-[12px] text-on-dark/50 md:flex">
        <kbd className="rounded-md bg-paper/10 px-1.5 py-0.5 font-mono text-[10.5px] text-on-dark/80">Ctrl</kbd>
        <kbd className="rounded-md bg-paper/10 px-1.5 py-0.5 font-mono text-[10.5px] text-on-dark/80">Enter</kbd>
        {review ? "logs it" : "moves on"}
      </span>
      <span className="flex-1" />
      {hold && <span className="hidden text-[13px] text-on-dark/65 sm:inline">{hold}</span>}
      {review ? (
        <GoButton id="log-button" hue={hue} disabled={!ready || pending} busy={pending} onClick={onLog} title="Ctrl + Enter">
          {pending ? (stage ?? "Logging…") : "Log ticket"}
        </GoButton>
      ) : (
        <GoButton hue={hue} disabled={!canNext} onClick={onNext} title="Ctrl + Enter">
          {label}
        </GoButton>
      )}
    </nav>
  );
}

/** The steps across the top: the desk, then six nodes joined by a line that fills as you go. */
function Rail({ desk, step, done, auto, onJump, onDesk }: { desk: Desk; step: Where_; done: Record<StepKey, boolean>; auto: Record<StepKey, boolean>; onJump: (s: StepKey) => void; onDesk: () => void }) {
  const look = DESK_LOOK[desk];
  const at = orderOf(step);
  return (
    <nav aria-label="Steps" className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-paper/10 p-1.5 shadow-[inset_0_0_0_1px_rgb(255_253_249/0.1)] backdrop-blur-md [animation:rise_.6s_var(--ease-soft)_both]">
      <button type="button" onClick={onDesk} title="Change the desk" className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold text-paper transition-transform hover:scale-105" style={{ background: look.hue, boxShadow: `0 6px 16px -6px ${look.hue}` }}>
        <look.icon size={14} />
        {look.label}
      </button>
      {STEPS.map((s, i) => {
        const current = s.key === step;
        const ok = done[s.key] && !current;
        return (
          <Fragment key={s.key}>
            <span aria-hidden="true" className="relative h-0.5 w-4 shrink-0 overflow-hidden rounded-full bg-paper/15 sm:w-6 xl:w-8">
              <span className="absolute inset-0 origin-left rounded-full bg-paper/75 transition-transform duration-700 ease-[var(--ease-soft)]" style={{ transform: `scaleX(${i <= at ? 1 : 0})`, transitionDelay: `${i * 40}ms` }} />
            </span>
            <button
              type="button"
              onClick={() => onJump(s.key)}
              aria-current={current ? "step" : undefined}
              title={s.label}
              className={cn("group flex shrink-0 items-center gap-1.5 rounded-full py-0.5 pr-1 pl-0.5 transition-colors", current && "bg-paper/10 pr-3")}
            >
              <span
                className={cn("relative grid size-7 place-items-center rounded-full font-mono text-[11.5px] font-semibold transition-[background-color,color,transform] duration-500 group-hover:scale-110", current ? "bg-paper text-ink aura" : ok ? "text-paper" : "bg-paper/10 text-on-dark/70")}
                style={current ? ({ "--a": look.hue } as CSSProperties) : ok ? { background: look.hue } : undefined}
              >
                {ok ? <IconCheck size={13} strokeWidth={2.6} className="[animation:pop-in_.35s_var(--ease-soft)_both]" /> : i + 1}
                {auto[s.key] && !current && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#0f2e27]" style={{ background: "#c6f36b" }} title="Snag AI filled this in" />}
              </span>
              <span className={cn("text-[12.5px] font-semibold whitespace-nowrap", current ? "text-paper" : "hidden text-on-dark/60 2xl:inline")}>{s.label}</span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
