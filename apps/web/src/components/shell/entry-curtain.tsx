"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { ENTRANCE_KEY } from "@/lib/motion";

function readEntranceFlag() {
  try {
    return typeof window !== "undefined" && window.sessionStorage.getItem(ENTRANCE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Right after sign-in, the app opens on the same green screen the sign-in
 * flood ended on. It folds into the sidebar on desktop (the sidebar is the
 * same green) or lifts away on phones, while the page rises in behind it.
 * Only plays on that one navigation; a refresh never shows it.
 */
export function EntryCurtain() {
  // Read once, on the client navigation from /login. Server render and hard loads get false.
  const [play] = useState(readEntranceFlag);
  const [done, setDone] = useState(false);

  useLayoutEffect(() => {
    if (!play) return;
    document.documentElement.dataset.entrance = "";
    try {
      window.sessionStorage.removeItem(ENTRANCE_KEY);
    } catch {
      // Nothing to clean up.
    }
  }, [play]);

  useEffect(() => {
    if (!play) return;
    const timer = window.setTimeout(() => {
      setDone(true);
      delete document.documentElement.dataset.entrance;
    }, 1700);
    return () => window.clearTimeout(timer);
  }, [play]);

  if (!play || done) return null;

  return (
    <div aria-hidden="true" className="entry-curtain grain-dark pointer-events-none fixed inset-0 z-[70] grid place-items-center bg-forest-900">
      <span className="fade-away grid size-20 place-items-center border border-on-dark/20 [--d:0.1s]">
        <svg viewBox="0 0 24 24" className="size-12 text-sand-400" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="square">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
    </div>
  );
}
