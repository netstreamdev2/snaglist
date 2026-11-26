/** A rubber-stamp roundel: the moment a ticket is finished. */
export function SignedOffStamp({ className, date = "25 NOV 2026" }: { className?: string; date?: string }) {
  return (
    <svg viewBox="0 0 160 160" className={className} aria-hidden="true">
      <defs>
        <path id="stamp-ring" d="M80 80m-58 0a58 58 0 1 1 116 0a58 58 0 1 1-116 0" />
      </defs>
      <g fill="none" stroke="currentColor">
        <circle cx="80" cy="80" r="74" strokeWidth="2.5" />
        <circle cx="80" cy="80" r="44" strokeWidth="1.5" />
      </g>
      <text
        fill="currentColor"
        style={{ fontFamily: "var(--font-martian)", fontSize: 10, fontWeight: 600 }}
      >
        {/* textLength = ring circumference minus a hair, so the text closes the loop exactly */}
        <textPath href="#stamp-ring" startOffset="0" textLength={358} lengthAdjust="spacing">
          SIGNED OFF · SNAGLIST · {date} ·
        </textPath>
      </text>
      <path d="m62 81 12 12 25-27" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
