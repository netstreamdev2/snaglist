/*
 * Snag AI: what the assistant sends back to the console and the phone.
 * Exact copy in apps/web/src/lib/ai-types.ts and apps/mobile/src/lib/ai-types.ts (keep them identical).
 */

export type SlaWord = "ok" | "risk" | "breached" | "paused" | "met" | "missed";

export type ProposalKind = "log_ticket" | "move_ticket" | "ticket_update" | "client_note";

export type AiCard =
  /** A ticket the answer is about: tap to open it. */
  | { type: "ticket"; id: string; code: string; title: string; status: string; priority: string; client: string | null; sla: SlaWord; slaText: string }
  /** A client the answer is about. */
  | { type: "client"; id: string; name: string; line: string }
  /** A figure worth seeing at a glance. */
  | { type: "figure"; label: string; value: string; note?: string }
  /** Something Snag AI prepared; nothing happens until the person confirms it. */
  | { type: "proposal"; id: string; kind: ProposalKind; heading: string; lines: [string, string][]; payload: Record<string, unknown> };

export type AiTurn = { role: "user" | "assistant"; text: string; cards?: AiCard[] };

export type AiAnswer = { ok: true; reply: string; cards: AiCard[]; provider: string } | { ok: false; error: string };

export type AiActResult = { ok: true; message: string; ticketId?: string; code?: string; clientId?: string } | { ok: false; error: string };

/** Snag AI's own colour: a violet no person wears, with lime nodes. */
export const SNAG_AI = { bg: "#4b3fd1", fg: "#efedff", node: "#c6f36b", name: "Snag AI" } as const;
