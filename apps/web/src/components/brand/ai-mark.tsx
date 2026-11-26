import { cn } from "@/lib/cn";

/**
 * Snaglist's AI mark. A sharp frame, open at the top-right, with a check
 * running out through the gap (the same move as the logo's check). The
 * check is traced through three square nodes: the AI looking over the
 * work and signing it off. With `thinking`, the nodes light in turn
 * along the stroke.
 */
const NODES = [
  { x: 5.6, y: 10.6, d: "0s" },
  { x: 9.1, y: 14.1, d: "0.3s" },
  { x: 18.6, y: 4.6, d: "0.6s" },
];

export function AiMark({ size = 20, thinking = false, className }: { size?: number; thinking?: boolean; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M3 8V3h5M3 16v5h5M16 21h5v-5" />
      <path d="M7 12l3.5 3.5L20 6" strokeOpacity={0.55} />
      {NODES.map((n) => (
        <rect
          key={n.d}
          x={n.x}
          y={n.y}
          width={2.8}
          height={2.8}
          fill="currentColor"
          stroke="none"
          className={cn(thinking && "ai-pulse")}
          style={thinking ? ({ "--d": n.d } as React.CSSProperties) : undefined}
        />
      ))}
    </svg>
  );
}

/** The AI's avatar: the mark in sand on a sharp forest tile. */
export function AiAvatar({ size = 32, thinking = false }: { size?: number; thinking?: boolean }) {
  return (
    <span
      className="grid shrink-0 place-items-center bg-forest-950 text-sand-400 shadow-[inset_0_0_0_1px_rgb(236_228_211/0.12)]"
      style={{ width: size, height: size }}
      title="Snaglist AI"
    >
      <AiMark size={Math.round(size * 0.7)} thinking={thinking} />
    </span>
  );
}
