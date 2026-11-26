"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

function greetingNow() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * Time-of-day greeting. The server renders a neutral line; the browser fills in the hour.
 * Without a name (while the session streams in) it reads "Good morning." on its own.
 */
export function Greeting({ name }: { name?: string }) {
  const greeting = useSyncExternalStore(noop, greetingNow, () => "Welcome back");
  return (
    <h1 className="font-display text-[34px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
      {name ? (
        <>
          {greeting}, <span className="display-italic text-forest-700">{name}.</span>
        </>
      ) : (
        <>{greeting}.</>
      )}
    </h1>
  );
}
