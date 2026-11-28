import { KITS, type Kit } from "@/lib/kits";

/**
 * What a trip is for. Each keeps one kit, the same as on the phone
 * (apps/mobile/src/components/trip-pickers.tsx), so a purpose reads the
 * same colour everywhere.
 */
export const PURPOSE_LOOK: Record<string, { kit: Kit; hint: string }> = {
  "Site visit": { kit: KITS[0]!, hint: "Work at a client's site" },
  "Call-out": { kit: KITS[5]!, hint: "Something's down, go now" },
  "Supplier run": { kit: KITS[8]!, hint: "Parts, stock, a vendor" },
  Collection: { kit: KITS[6]!, hint: "Fetch or drop off kit" },
  Other: { kit: KITS[10]!, hint: "Anything else for work" },
};
export const PURPOSES = Object.keys(PURPOSE_LOOK);

/** Job titles that drive for work (the same rule as the phone). */
export const drivesForWork = (title: string | null | undefined) => Boolean(title && /technician|field/i.test(title));
