"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { ENTRANCE_KEY } from "@/lib/motion";

/** Sign-in stamps the flag with the time; anything older is stale (e.g. the navigation failed). */
const FRESH_MS = 10_000;

function readFreshFlag() {
  try {
    const at = Number(window.sessionStorage.getItem(ENTRANCE_KEY));
    return at > 0 && Date.now() - at < FRESH_MS;
  } catch {
    return false;
  }
}

const noSubscription = () => () => {};

/**
 * Right after sign-in, the app opens on the same green screen the sign-in
 * flood ended on. It folds into the sidebar on desktop (the sidebar is the
 * same green) or lifts away on phones, while the page rises in behind it.
 *
 * Hydration-safe: the server snapshot is always "no curtain", so a hard load
 * can never mismatch. On the client navigation from /login the flag is read
 * in the first render, so the curtain is there from the first frame.
 */
export function EntryCurtain() {
  const flagged = useSyncExternalStore(noSubscription, readFreshFlag, () => false);
  // Latch it: the flag is removed once read, but the curtain must finish playing.
  const [latched, setLatched] = useState(false);
  if (flagged && !latched) setLatched(true);
  const play = flagged || latched;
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
