"use client";

import { rememberKits } from "@/lib/kits";

/*
 * Hands the workspace's kits (each member's own colour, memberships.kit) to
 * kitFor() before anything else in the shell draws a person (2026-12-08).
 * It renders first in the (app) layout, so on the server and in the browser
 * alike every Avatar after it already wears the right colour. No pixels.
 */
export function KitRoster({ kits }: { kits: Record<string, number> }) {
  rememberKits(kits);
  return null;
}
