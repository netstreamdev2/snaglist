"use client";

import { usePathname } from "next/navigation";
import { createContext, use, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Pages already in the glass look (2026-12-05). The Overview came first and
 * was approved, then All tickets and Chat, then Clients (2026-12-07); the rest
 * of the console follows. (Logging a ticket brings its own: a stage over the
 * page, tickets/intake/stage.tsx.)
 * Server-rendered from the path, so there's no flash of the old look.
 */
const GLASS = ["/dashboard", "/tickets", "/chat", "/clients", "/tasks", "/diary", "/notes", "/deliveries", "/stock", "/suppliers"];
const STAGE = "/tickets/new";

const LookContext = createContext(false);

/**
 * Whether the page around you is in the glass look. For pieces shared with
 * pages that haven't moved yet (a sheet, an equipment list), so each page
 * keeps one look all the way through.
 */
export const useGlassLook = () => use(LookContext);

/** The shell's outer frame: sets `data-look="glass"` for the pages above and lights the backdrop behind them. */
export function LookScope({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The ticket stage opens over the page you were on (the URL says /tickets/new):
  // keep that page's look underneath, so it doesn't change behind the blur.
  const [under, setUnder] = useState(pathname);
  if (pathname !== STAGE && pathname !== under) setUnder(pathname);
  const glass = GLASS.includes(pathname === STAGE ? under : pathname);
  return (
    <div data-look={glass ? "glass" : undefined} className="grain min-h-dvh">
      {glass && <GlassWorld />}
      <LookContext value={glass}>{children}</LookContext>
    </div>
  );
}

/*
 * Soft lights behind the glass: forest and sage on the left, warm sand and
 * ochre on the right, a little teal and rose low down. Light and blurred, so
 * the panels above stay easy to read. They drift slowly; reduced motion holds them still.
 */
const LIGHTS: { c: string; x: string; y: string; w: string; o: number; tx: string; ty: string; dur: string; d?: string }[] = [
  { c: "#5e8e7e", x: "-12%", y: "-18%", w: "58vw", o: 0.42, tx: "10%", ty: "8%", dur: "46s" },
  { c: "#e3b874", x: "62%", y: "-22%", w: "52vw", o: 0.42, tx: "-8%", ty: "10%", dur: "52s", d: "-12s" },
  { c: "#a6dcd8", x: "38%", y: "34%", w: "40vw", o: 0.38, tx: "-12%", ty: "-6%", dur: "40s", d: "-20s" },
  { c: "#e0a7b1", x: "-8%", y: "62%", w: "40vw", o: 0.26, tx: "14%", ty: "-10%", dur: "58s", d: "-6s" },
  { c: "#bcd5ee", x: "74%", y: "58%", w: "42vw", o: 0.34, tx: "-10%", ty: "-8%", dur: "50s", d: "-30s" },
];

function GlassWorld() {
  return (
    <div className="glass-world" aria-hidden="true">
      {LIGHTS.map((l) => (
        <span key={l.c} style={{ "--c": l.c, "--x": l.x, "--y": l.y, "--w": l.w, "--o": l.o, "--tx": l.tx, "--ty": l.ty, "--dur": l.dur, "--d": l.d ?? "0s" } as CSSProperties} />
      ))}
    </div>
  );
}
