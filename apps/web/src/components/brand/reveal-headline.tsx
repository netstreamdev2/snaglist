import { Fragment, type CSSProperties } from "react";
import { cn } from "@/lib/cn";

/**
 * A headline whose words rise out of a mask one after another, with a
 * hand-drawn signature stroke under the accent words once they land.
 */
export function RevealHeadline({
  as: Tag = "h2",
  lead,
  accent,
  stacked = false,
  delay = 0,
  className,
  accentClassName,
}: {
  as?: "h1" | "h2" | "p";
  lead: string;
  accent: string;
  /** Put the accent on its own line */
  stacked?: boolean;
  /** Seconds before the first word */
  delay?: number;
  className?: string;
  accentClassName?: string;
}) {
  const leadWords = lead.split(" ");
  const accentWords = accent.split(" ");
  const total = leadWords.length + accentWords.length;

  const word = (text: string, index: number) => (
    <span className="-mr-[0.08em] -mb-[0.16em] inline-block overflow-hidden pr-[0.08em] pb-[0.16em] align-bottom">
      <span className="word-in" style={{ "--i": index, "--d": `${delay}s` } as CSSProperties}>
        {text}
      </span>
    </span>
  );

  return (
    <Tag className={className}>
      <span className="sr-only">
        {lead} {accent}
      </span>
      <span aria-hidden="true">
        {leadWords.map((w, k) => (
          <Fragment key={`l${k}`}>
            {word(w, k)}{" "}
          </Fragment>
        ))}
        {stacked && <br />}
        <span className={cn("relative inline-block", accentClassName)}>
          {accentWords.map((w, k) => (
            <Fragment key={`a${k}`}>
              {word(w, leadWords.length + k)}
              {k < accentWords.length - 1 && " "}
            </Fragment>
          ))}
          <svg className="absolute -bottom-[0.14em] left-0 h-[0.3em] w-full overflow-visible" viewBox="0 0 240 24" preserveAspectRatio="none" fill="none">
            <path
              d="M3 15 C 46 5, 92 21, 138 11 S 206 6, 237 13"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pathLength={1}
              className="draw"
              style={{ "--d": `${delay + total * 0.09 + 0.45}s`, "--dur": "0.9s" } as CSSProperties}
            />
          </svg>
        </span>
      </span>
    </Tag>
  );
}
