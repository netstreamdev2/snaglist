/** Shared by server and browser, so both print the same local times. */
const ZONE = "Africa/Johannesburg";
const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "2026-11-28T09:41" in Johannesburg time. */
export function localTime(d: Date | string | number) {
  const p = Object.fromEntries(parts.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

