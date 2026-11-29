import { cn } from "@/lib/cn";
import { SNAG_AI } from "@/lib/ai-types";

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

export function AiMark({ size = 20, thinking = false, className, node }: { size?: number; thinking?: boolean; className?: string; /** The nodes' colour (the stroke follows currentColor). */ node?: string }) {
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
          fill={node ?? "currentColor"}
          stroke="none"
          className={cn(thinking && "ai-pulse")}
          style={thinking ? ({ "--d": n.d } as React.CSSProperties) : undefined}
        />
      ))}
    </svg>
  );
}

/**
 * Snag AI's face: its own colour (a violet no person wears), the mark in
 * pale lavender, and the three nodes in lime. While it works, the nodes
 * light in turn. Colour means identity: this is always the AI.
 */
export function AiAvatar({ size = 32, thinking = false }: { size?: number; thinking?: boolean }) {
  return (
    <span className="grid shrink-0 place-items-center shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)]" style={{ width: size, height: size, background: SNAG_AI.bg, color: SNAG_AI.fg }} title="Snag AI">
      <AiMark size={Math.round(size * 0.7)} thinking={thinking} node={SNAG_AI.node} />
    </span>
  );
}
