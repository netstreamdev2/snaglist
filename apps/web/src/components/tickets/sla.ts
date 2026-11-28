import { formatDuration } from "@/lib/datetime";
import { isClosed, type Ticket } from "@/lib/mock-data";
import { formatClock, slaState } from "@/components/ui/primitives";

export type SlaKind = "met" | "missed" | "paused" | "ok" | "risk" | "breach" | "none";

/** One plain answer about a ticket's SLA, for rows, filters and the detail drawer. */
export function slaView(t: Ticket): { kind: SlaKind; label: string; detail: string } {
  if (t.slaResult) {
    return t.slaResult.met
      ? { kind: "met", label: "Met", detail: `${formatDuration(t.slaResult.marginMin)} spare` }
      : { kind: "missed", label: "Missed", detail: `by ${formatDuration(t.slaResult.marginMin)}` };
  }
  if (isClosed(t.status) || t.slaMinutesLeft === undefined || !t.slaTotal) return { kind: "none", label: "No SLA", detail: "" };
  if (t.status === "third_party") return { kind: "paused", label: "Paused", detail: `${formatClock(t.slaMinutesLeft)} left` };
  const state = slaState(t.slaMinutesLeft, t.slaTotal);
  return {
    kind: state,
    label: state === "breach" ? "Breached" : state === "risk" ? "At risk" : "On track",
    detail: `${formatClock(t.slaMinutesLeft)} ${state === "breach" ? "over" : "left"}`,
  };
}
