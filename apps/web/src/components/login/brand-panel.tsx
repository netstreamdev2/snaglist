"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The sign-in brand panel. Tracks a mouse pointer as --px / --py (-1…1),
 * which the spotlight and the live story's tilt read. The variables are
 * registered in globals.css, so they ease rather than jump. Touch and pen
 * input are ignored.
 */
export function BrandPanel({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);

  function set(x: number, y: number) {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      ref.current?.style.setProperty("--px", x.toFixed(3));
      ref.current?.style.setProperty("--py", y.toFixed(3));
    });
  }

  function onMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  }

  return (
    <aside ref={ref} onPointerMove={onMove} onPointerLeave={() => set(0, 0)} className={cn("pointer-panel", className)}>
      {children}
    </aside>
  );
}
