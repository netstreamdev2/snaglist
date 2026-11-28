"use client";

import { kitFor } from "@/lib/kits";
import { usePeople } from "@/components/live/live-data";

/**
 * A person's square: their initials on their kit colour, with a slanted
 * second-kit band, the same colour as on the phone (kitFor is shared).
 * Reads real people under the workspace layout, demo people elsewhere.
 */
export function Avatar({ id, size = 28 }: { id: string; size?: number }) {
  const person = usePeople()[id];
  if (!person) return null;
  const kit = kitFor(person.id);
  return (
    <span
      title={person.name}
      className="relative inline-grid shrink-0 place-items-center overflow-hidden font-semibold tracking-tight select-none"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), backgroundColor: kit.bg, color: kit.fg }}
    >
      <span aria-hidden="true" className="absolute" style={{ top: -size * 0.35, right: -size * 0.45, width: size, height: size * 0.7, backgroundColor: kit.away, transform: "rotate(-18deg)" }} />
      <span aria-hidden="true" className="relative">
        {person.initials}
      </span>
      <span className="sr-only">{person.name}</span>
    </span>
  );
}
