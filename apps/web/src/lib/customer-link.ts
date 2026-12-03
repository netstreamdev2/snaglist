/** What public_ticket() returns: customer-safe fields only. */
export type PublicTicket = {
  workspace: string;
  code: string;
  title: string;
  status: "new" | "in_progress" | "en_route" | "on_site" | "waiting_client" | "third_party" | "done";
  priority: string;
  desk: "support" | "field" | "dev";
  client: string | null;
  site: string | null;
  logged_at: string;
  closed_at: string | null;
  resolution: string | null;
  waiting: "client" | "third_party" | null;
  expires_at: string | null;
  team: string[];
  steps: { to: string; reopened: boolean; at: string }[];
  messages: { from_customer: boolean; name: string; body: string; at: string }[];
  signoff: { name: string | null; signature: string | null; rating: number | null; at: string; no_signature: boolean } | null;
};

/** The ticket's status, in the customer's words. */
export const CUSTOMER_STATUS: Record<PublicTicket["status"], { label: string; line: string }> = {
  new: { label: "Logged", line: "We have your request and are finding the right person." },
  in_progress: { label: "Being worked on", line: "Someone is working on it now." },
  en_route: { label: "On the way to you", line: "A technician is driving to your site." },
  on_site: { label: "On site", line: "A technician is with you, working on it." },
  waiting_client: { label: "Waiting on you", line: "We need something from you to carry on. See the messages below." },
  third_party: { label: "Waiting on a supplier", line: "We're waiting on a supplier or provider, and following up with them." },
  done: { label: "Resolved", line: "This is done. Reply below if anything isn't right." },
};

/** The steps the customer's progress bar walks. */
export const CUSTOMER_TRACK = [
  { key: "logged", label: "Logged", statuses: ["new"] },
  { key: "working", label: "Working on it", statuses: ["in_progress", "en_route", "on_site", "waiting_client", "third_party"] },
  { key: "done", label: "Resolved", statuses: ["done"] },
] as const;

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
