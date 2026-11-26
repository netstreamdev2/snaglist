"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Numbers that roll like a mechanical counter. On mount every digit rolls up
 * from 0; when the value changes, only the digits that differ roll.
 */
export function Odometer({ value, className }: { value: string; className?: string }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const shown = armed ? value : value.replace(/\d/g, "0");

  return (
    <span className={cn("inline-flex leading-none tabular-nums", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex">
        {shown.split("").map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} className="relative inline-block h-[1em] w-[0.62em] overflow-hidden">
              <span
                className="absolute inset-x-0 top-0 flex flex-col text-center transition-transform duration-[1300ms] ease-soft"
                style={{ transform: `translateY(-${Number(ch)}em)`, transitionDelay: `${i * 90}ms` }}
              >
                {Array.from({ length: 10 }, (_, d) => (
                  <span key={d} className="block h-[1em] leading-none">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span key={i}>{ch}</span>
          ),
        )}
      </span>
    </span>
  );
}
