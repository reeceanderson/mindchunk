/** Calendar date maths, all in the browser's local time. Weeks start on Monday. */
import { nextOccurrence, type Repeat } from "@/lib/repeat";

export const DAY_MS = 86_400_000;

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function startOfWeek(d: Date) {
  const day = (d.getDay() + 6) % 7; // Monday = 0
  return startOfDay(addDays(d, -day));
}

/** The 42 days (6 weeks) shown for the month containing `d`. */
export function monthGrid(d: Date): Date[] {
  const first = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export const weekDays = (d: Date) => Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(d), i));

export const minutesIntoDay = (d: Date) => d.getHours() * 60 + d.getMinutes();
export const atMinutes = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
export const snap = (minutes: number, step = 15) => Math.round(minutes / step) * step;

export const fmtTime = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const fmtMonth = (d: Date) => d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
export const fmtDay = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
export const weekdayShort = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short" });

export function fmtRange(days: Date[]) {
  const a = days[0];
  const b = days[days.length - 1];
  const sameMonth = a.getMonth() === b.getMonth();
  const left = a.toLocaleDateString(undefined, { day: "numeric", month: sameMonth ? undefined : "short" });
  const right = b.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return `${left} – ${right}`;
}

/**
 * Adds the later times of repeating captures that fall between `from` and `to`,
 * as copies of the capture with their own start (and end). The series itself
 * starts at the capture's due time; the copies keep its id.
 */
export function withRepeats<C extends { due_at: string | null; ends_at: string | null; repeat: Repeat | null; repeat_from: string | null; done: boolean }>(
  chunks: C[],
  from: Date,
  to: Date,
): C[] {
  const out = [...chunks];
  for (const c of chunks) {
    if (!c.repeat || !c.due_at || c.done) continue;
    const anchor = new Date(c.repeat_from ?? c.due_at);
    const length = c.ends_at ? Date.parse(c.ends_at) - Date.parse(c.due_at) : null;
    let t = nextOccurrence(anchor, c.repeat, new Date(Math.max(Date.parse(c.due_at), from.getTime() - 1)));
    for (let n = 0; t < to && n < 400; n++) {
      out.push({ ...c, due_at: t.toISOString(), ends_at: length == null ? null : new Date(t.getTime() + length).toISOString() });
      t = nextOccurrence(anchor, c.repeat, t);
    }
  }
  return out;
}
