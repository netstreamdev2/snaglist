"use client";

import { useId, type CSSProperties } from "react";
import { CHECK, LETTERS, TICKET } from "./logo";

/** Wordmark letters in reading order (by their left edge), so they rise left to right. */
const ORDERED_LETTERS = LETTERS.map((d) => ({ d, x: Number.parseFloat(d.slice(2)) })).sort((a, b) => a.x - b.x);

/**
 * The Snaglist logo, drawing itself: the mark wipes in left to right, the
 * check is drawn like a pen tick and gives a small pop, then the letters
 * rise one after another. Same geometry as <Logo />. With reduced motion
 * it simply appears.
 */
export function AnimatedLogo({
  className,
  delay = 0,
  wordmark = true,
  title = "Snaglist",
}: {
  className?: string;
  /** Seconds before the mark starts */
  delay?: number;
  wordmark?: boolean;
  title?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const wipe = `${id}-wipe`;
  const tick = `${id}-tick`;

  return (
    <svg
      viewBox={wordmark ? "532 270 2076 462" : "532 270 620 462"}
      fill="currentColor"
      role="img"
      aria-label={title}
      className={className}
      style={{ "--d": `${delay}s` } as CSSProperties}
    >
      <defs>
        {/* A white bar that grows left to right reveals the mark */}
        <mask id={wipe} maskUnits="userSpaceOnUse" x="-200" y="-200" width="2500" height="2000">
          <rect x="-60" y="-60" width="2170" height="1710" fill="#fff" className="wipe-x" />
        </mask>
        {/* A thick stroke along the check's centre line, drawn like a pen */}
        <mask id={tick} maskUnits="userSpaceOnUse" x="-400" y="-400" width="1700" height="1500">
          <path
            d="M-40 330 L252 540 L860 -30"
            fill="none"
            stroke="#fff"
            strokeWidth={270}
            strokeLinejoin="round"
            pathLength={1}
            className="draw"
            style={{ "--d": `${delay + 0.5}s`, "--dur": "0.45s" } as CSSProperties}
          />
        </mask>
      </defs>

      <g transform="translate(539 279) scale(0.277876 0.277876) translate(10.63 16.03)">
        <g mask={`url(#${wipe})`}>
          {TICKET.map((d) => (
            <path key={d.slice(0, 24)} d={d} />
          ))}
        </g>
      </g>

      <g transform="translate(737 278) scale(0.498806 0.498805) translate(4.97 2.08)">
        <g mask={`url(#${tick})`} className="pop-once" style={{ "--d": `${delay + 0.9}s` } as CSSProperties}>
          <path d={CHECK} />
        </g>
        {wordmark &&
          ORDERED_LETTERS.map(({ d }, i) => (
            <path key={d.slice(0, 24)} d={d} className="letter-in" style={{ "--i": i, "--d": `${delay + 0.65}s` } as CSSProperties} />
          ))}
      </g>
    </svg>
  );
}
