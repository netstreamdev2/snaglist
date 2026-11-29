/*
 * CRM phase 3: the pipeline and the numbers behind the Customers
 * dashboard. Plain functions over the records the pages already load.
 */
import type { ClientContract, ClientRecord } from "./client-types";
import { isClosed, type Ticket } from "./mock-data";

export type DealStage = "lead" | "qualified" | "quote" | "negotiation" | "won" | "lost";
export const OPEN_STAGES: DealStage[] = ["lead", "qualified", "quote", "negotiation"];

export const DEAL_STAGE: Record<DealStage, { label: string; hint: string; chance: number }> = {
  lead: { label: "Lead", hint: "Someone's interested", chance: 10 },
  qualified: { label: "Qualified", hint: "Real need, budget, a decision-maker", chance: 25 },
  quote: { label: "Quote sent", hint: "They have our price", chance: 50 },
  negotiation: { label: "Negotiating", hint: "Agreeing the details", chance: 75 },
  won: { label: "Won", hint: "Signed", chance: 100 },
  lost: { label: "Lost", hint: "Not this time", chance: 0 },
};

export type Deal = {
  id: string;
  clientId: string;
  contactId: string | null;
  title: string;
  stage: DealStage;
  valueCents: number;
  billing: "monthly" | "annual" | "once";
  /** Set by hand; otherwise the stage's usual chance. */
  probability: number | null;
  owner: string | null;
  expectedClose: string | null;
  lostReason: string | null;
  notes: string;
  stageChangedAt: string;
  closedAt: string | null;
  createdAt: string;
};

export const chanceOf = (d: Deal) => d.probability ?? DEAL_STAGE[d.stage].chance;

/** What a deal is worth over its first year (monthly × 12; annual and once-off as they are). */
export const yearValue = (d: Pick<Deal, "valueCents" | "billing">) => (d.billing === "monthly" ? d.valueCents * 12 : d.valueCents);

/** A contract's recurring revenue per month (once-off work isn't recurring). */
export const monthlyOf = (c: Pick<ClientContract, "valueCents" | "billing">) => (c.valueCents === null ? 0 : c.billing === "monthly" ? c.valueCents : c.billing === "annual" ? Math.round(c.valueCents / 12) : 0);

/**
 * Whole numbers grouped in threes with a plain space ("12 500"). Not
 * toLocaleString: Node and the browser disagree on which space en-ZA uses,
 * which breaks hydration.
 */
export const grouped = (n: number) => {
  const sign = n < 0 ? "-" : "";
  return sign + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

export const rand = (cents: number, compact = false) => {
  const r = cents / 100;
  if (compact && Math.abs(r) >= 1_000_000) return `R ${(r / 1_000_000).toFixed(1)}m`;
  if (compact && Math.abs(r) >= 10_000) return `R ${Math.round(r / 1000)}k`;
  return `R ${grouped(r)}`;
};

export type HealthBand = "healthy" | "watch" | "risk";
export type ClientHealth = { score: number; band: HealthBand; reasons: { text: string; points: number }[] };

/**
 * A client's health, 0 to 100: start at 100 and take off points for what
 * worries us. Breached and piled-up tickets, missed SLAs lately, reopened
 * work, faulty equipment, nobody talking to them, a contract running out
 * with no renewal. Each reason is listed, so the score is never a mystery.
 */
export function healthOf(c: ClientRecord, tickets: Ticket[], lastContactMs: number | null, nowMs: number): ClientHealth {
  const reasons: ClientHealth["reasons"] = [];
  const mine = tickets.filter((t) => t.clientId === c.id);
  const open = mine.filter((t) => !isClosed(t.status));
  const breached = open.filter((t) => (t.slaMinutesLeft ?? 1) < 0 && t.status !== "third_party").length;
  if (breached) reasons.push({ text: `${breached} breached ticket${breached === 1 ? "" : "s"}`, points: Math.min(36, breached * 12) });
  if (open.length > 3) reasons.push({ text: `${open.length} tickets open`, points: Math.min(15, (open.length - 3) * 5) });
  const recent = mine.filter((t) => t.slaResult && t.closedAtMs && nowMs - t.closedAtMs < 90 * 86400000);
  const missed = recent.filter((t) => t.slaResult && !t.slaResult.met).length;
  if (missed) reasons.push({ text: `${missed} SLA${missed === 1 ? "" : "s"} missed in 90 days`, points: Math.min(20, missed * 7) });
  const reopened = mine.filter((t) => (t.reopenCount ?? 0) > 0).length;
  if (reopened) reasons.push({ text: `${reopened} reopened`, points: Math.min(10, reopened * 5) });
  const faults = c.sites.flatMap((s) => s.assets).filter((a) => a.health === "fault").length;
  if (faults) reasons.push({ text: `${faults} faulty item${faults === 1 ? "" : "s"}`, points: Math.min(16, faults * 8) });
  if (c.status === "active") {
    const quiet = lastContactMs === null ? null : Math.floor((nowMs - lastContactMs) / 86400000);
    if (quiet === null || quiet > 60) reasons.push({ text: quiet === null ? "Nobody's logged a conversation" : `No conversation in ${quiet} days`, points: 10 });
  }
  if (c.terms?.endsOn && c.terms.renewal !== "auto") {
    const left = Math.round((Date.parse(c.terms.endsOn) - nowMs) / 86400000);
    if (left >= 0 && left <= 30) reasons.push({ text: `Contract ends in ${left} days`, points: 10 });
  }
  const score = Math.max(0, 100 - reasons.reduce((n, r) => n + r.points, 0));
  return { score, band: score >= 75 ? "healthy" : score >= 50 ? "watch" : "risk", reasons: reasons.sort((a, b) => b.points - a.points) };
}

export const BAND: Record<HealthBand, { label: string; tone: string }> = {
  healthy: { label: "Healthy", tone: "#1f7a4d" },
  watch: { label: "Watch", tone: "#b45309" },
  risk: { label: "At risk", tone: "#b3261e" },
};
