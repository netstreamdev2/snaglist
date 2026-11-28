/**
 * Date helpers for local "YYYY-MM-DDTHH:mm" strings. Pure arithmetic with
 * no `Date.now()` and no locale formatting, so server and client always
 * render the same text.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(value: string) {
  const [date = "", time = "00:00"] = value.split("T");
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const [h = 0, min = 0] = time.split(":").map(Number);
  return { y, m, d, h, min };
}

/** Minutes since the epoch, treating the string as UTC (only differences matter). */
function toMinutes(value: string) {
  const { y, m, d, h, min } = parts(value);
  return Date.UTC(y, m - 1, d, h, min) / 60000;
}

export function minutesBetween(from: string, to: string) {
  return Math.round(toMinutes(to) - toMinutes(from));
}

export function addMinutes(value: string, minutes: number) {
  const t = new Date((toMinutes(value) + minutes) * 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

export function datePart(value: string) {
  return value.split("T")[0] ?? "";
}

/** "Today, 13:12" · "Yesterday, 15:50" · "23 Nov, 09:15" */
export function formatWhen(value: string, now: string) {
  const { d, m, h, min } = parts(value);
  const time = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  const days = Math.round((toMinutes(`${datePart(now)}T00:00`) - toMinutes(`${datePart(value)}T00:00`)) / 1440);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return `${d} ${MONTHS[m - 1]}, ${time}`;
}

/** "35m" · "3h 55m" · "2d 4h" */
export function formatDuration(minutes: number) {
  const m = Math.abs(Math.round(minutes));
  if (m < 60) return `${m}m`;
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h}h ${r}m` : `${h}h`;
  }
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return h ? `${d}d ${h}h` : `${d}d`;
}
