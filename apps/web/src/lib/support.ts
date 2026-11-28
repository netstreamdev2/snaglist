/** Support access: how long a workspace admin can let Snaglist support look inside. */
export const DURATIONS = [1, 8, 24, 72, 168] as const;
export type Duration = (typeof DURATIONS)[number];

export const durationLabel = (h: number) => (h < 24 ? `${h} hour${h === 1 ? "" : "s"}` : `${h / 24} day${h === 24 ? "" : "s"}`);
export const durationShort = (h: number) => (h < 24 ? `${h}h` : `${h / 24}d`);

/** A grant as the screens need it. Dates are pre-formatted on the server (Africa/Johannesburg). */
export type SupportGrant = {
  id: string;
  grantedBy: string;
  reason: string;
  includeChat: boolean;
  startsAt: string;
  expiresAt: string;
  /** ISO, for live countdowns in the browser */
  startsIso: string;
  expiresIso: string;
  endedBy: string | null;
  endedAt: string | null;
  state: "live" | "ended" | "expired";
};

/** Snaglist support asking a workspace for access. Dates are pre-formatted on the server. */
export type SupportRequest = {
  id: string;
  requesterName: string;
  reason: string;
  hours: number;
  includeChat: boolean;
  createdAt: string;
  createdIso: string;
  decidedAt: string | null;
  /** "open" only while it can still be answered */
  status: "open" | "approved" | "declined" | "withdrawn" | "expired";
};
