"use client";

import { useState } from "react";
import { kitFor } from "@/lib/kits";
import { usePeople } from "@/components/live/live-data";

/**
 * A person's square, in their kit colour (the same as on the phone; kitFor
 * is shared). Without a photo: their initials on the kit, with a slanted
 * second-kit band. With a photo: the photo inside a kit-coloured frame,
 * and the second kit as a slanted wedge over the top-right corner, so colour
 * still says who it is. Falls back to initials if the photo can't load.
 * Reads real people under the workspace layout, demo people elsewhere.
 */
export function Avatar({ id, size = 28 }: { id: string; size?: number }) {
  const person = usePeople()[id];
  const [broken, setBroken] = useState<string | null>(null);
  if (!person) return null;
  const kit = kitFor(person.id);
  const photo = person.photo && broken !== person.photo ? person.photo : null;

  if (photo) {
    const frame = Math.max(2, Math.round(size * 0.075));
    const wedge = Math.round(size * 0.46);
    return (
      <span title={person.name} className="avatar-tile relative inline-block shrink-0 overflow-hidden select-none" style={{ width: size, height: size, padding: frame, backgroundColor: kit.bg }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- our own cached route, already a small square */}
        <img src={photo} alt="" width={size} height={size} loading="lazy" decoding="async" draggable={false} onError={() => setBroken(photo)} className="block size-full object-cover" style={{ backgroundColor: kit.away }} />
        <span aria-hidden="true" className="absolute" style={{ top: -wedge * 0.62, right: -wedge * 0.62, width: wedge, height: wedge, backgroundColor: kit.away, transform: "rotate(-18deg) skewX(-18deg)", boxShadow: `0 0 0 ${Math.max(1, frame * 0.6)}px ${kit.bg}` }} />
        <span className="sr-only">{person.name}</span>
      </span>
    );
  }

  return (
    <span
      title={person.name}
      className="avatar-tile relative inline-grid shrink-0 place-items-center overflow-hidden font-semibold tracking-tight select-none"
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
