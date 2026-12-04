import { color } from "./theme";

/**
 * Kits (experimental, phone app first). Forest and sand stay home; on top
 * of them, every person (and later every client and desk) wears one kit
 * colour, always the same one, so colour means "who" at a glance.
 * Deep, saturated colours that sit with forest and sand; each has the
 * text colour that reads on it and a lighter "away" shade for pairings.
 * Our own palette: not any league's or club's.
 */
export type Kit = { name: string; bg: string; fg: string; sub: string; away: string };

export const KITS: Kit[] = [
  { name: "Forest", bg: color.forest700, fg: color.paper, sub: "#a7c7b9", away: "#2f6d5d" },
  { name: "Claret", bg: "#6b1f2e", fg: color.paper, sub: "#e0a7b1", away: "#8a3243" },
  { name: "Ochre", bg: "#b7791f", fg: color.paper, sub: "#fbe3b8", away: "#cf9340" },
  { name: "Midnight", bg: "#1d2a4d", fg: color.paper, sub: "#a9b6dd", away: "#2f4170" },
  { name: "Teal", bg: "#0f6e6e", fg: color.paper, sub: "#a6dcd8", away: "#1d8a87" },
  { name: "Brick", bg: "#a3412a", fg: color.paper, sub: "#f3c0b2", away: "#bd5a40" },
  { name: "Plum", bg: "#4a2a5c", fg: color.paper, sub: "#d1b6e0", away: "#643e7a" },
  { name: "Olive", bg: "#5c6b2a", fg: color.paper, sub: "#dbe3b4", away: "#77873d" },
  { name: "Harbour", bg: "#2f5d8a", fg: color.paper, sub: "#bcd5ee", away: "#4677a7" },
  { name: "Sand", bg: color.sand400, fg: color.ink, sub: color.sand700, away: color.sand300 },
  { name: "Charcoal", bg: "#23272a", fg: color.paper, sub: "#b8bec2", away: "#3a4045" },
];

/** Forest and sand are the house colours: nobody wears them. */
const WORN = KITS.filter((k) => k.name !== "Forest" && k.name !== "Sand");

/** The same id always gets the same kit. */
export function kitFor(id: string): Kit {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const kit = KITS[(h >>> 0) % KITS.length]!;
  return WORN.includes(kit) ? kit : WORN[(h >>> 0) % WORN.length]!;
}

/** Kits for meaning, not identity. */
export const roleKit = { admin: KITS[0]!, user: KITS[9]! } as const;
