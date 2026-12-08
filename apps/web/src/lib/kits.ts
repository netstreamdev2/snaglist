
/**
 * Kits: kept identical to apps/mobile/src/lib/kits.ts (same palette, same
 * per-person rule), so a person wears the same colour on the phone and the web.
 * Forest and sand stay home; on top
 * of them, every person (and later every client and desk) wears one kit
 * colour, always the same one, so colour means "who" at a glance.
 * Deep, saturated colours that sit with forest and sand; each has the
 * text colour that reads on it and a lighter "away" shade for pairings.
 * Our own palette: not any league's or club's.
 */
export type Kit = { name: string; bg: string; fg: string; sub: string; away: string };

export const KITS: Kit[] = [
  { name: "Forest", bg: "#1a4f43", fg: "#fffdf9", sub: "#a7c7b9", away: "#2f6d5d" },
  { name: "Claret", bg: "#6b1f2e", fg: "#fffdf9", sub: "#e0a7b1", away: "#8a3243" },
  { name: "Ochre", bg: "#b7791f", fg: "#fffdf9", sub: "#fbe3b8", away: "#cf9340" },
  { name: "Midnight", bg: "#1d2a4d", fg: "#fffdf9", sub: "#a9b6dd", away: "#2f4170" },
  { name: "Teal", bg: "#0f6e6e", fg: "#fffdf9", sub: "#a6dcd8", away: "#1d8a87" },
  { name: "Brick", bg: "#a3412a", fg: "#fffdf9", sub: "#f3c0b2", away: "#bd5a40" },
  { name: "Plum", bg: "#4a2a5c", fg: "#fffdf9", sub: "#d1b6e0", away: "#643e7a" },
  { name: "Olive", bg: "#5c6b2a", fg: "#fffdf9", sub: "#dbe3b4", away: "#77873d" },
  { name: "Harbour", bg: "#2f5d8a", fg: "#fffdf9", sub: "#bcd5ee", away: "#4677a7" },
  { name: "Sand", bg: "#d6c7a8", fg: "#10241f", sub: "#7a6849", away: "#e8dfcd" },
  { name: "Charcoal", bg: "#23272a", fg: "#fffdf9", sub: "#b8bec2", away: "#3a4045" },
];

/** Forest and sand are the house colours: nobody wears them. */
const WORN = KITS.filter((k) => k.name !== "Forest" && k.name !== "Sand");

/*
 * Each member's own kit (2026-12-08): memberships.kit, chosen by the
 * database when they join so nobody in a workspace shares a colour while
 * there are kits to go round. The apps remember the workspace's kits as soon
 * as they know who's signed in (rememberKits); anyone not in the list
 * (clients, desks, someone just added) falls back to the hash below, which
 * is also how the database picks a newcomer's first choice.
 */
const assigned = new Map<string, number>();

/** Remember who wears which kit (user id → index into KITS). */
export function rememberKits(kits: Record<string, number | null | undefined>) {
  for (const [id, k] of Object.entries(kits)) if (typeof k === "number" && KITS[k] && WORN.includes(KITS[k]!)) assigned.set(id, k);
}

/** The same id always gets the same kit: their assigned one, else from the id. */
export function kitFor(id: string): Kit {
  const own = assigned.get(id);
  if (own !== undefined) return KITS[own]!;
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const kit = KITS[(h >>> 0) % KITS.length]!;
  return WORN.includes(kit) ? kit : WORN[(h >>> 0) % WORN.length]!;
}

/** Kits for meaning, not identity. */
export const roleKit = { admin: KITS[0]!, user: KITS[9]! } as const;
