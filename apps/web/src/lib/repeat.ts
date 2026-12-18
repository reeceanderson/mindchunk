/**
 * Repeating reminders: daily, weekly, monthly, yearly. Pure date maths, used by
 * the server (in the user's time zone) and the calendar (in the browser's).
 */

export const REPEATS = ["daily", "weekly", "monthly", "yearly"] as const;
export type Repeat = (typeof REPEATS)[number];

export const isRepeat = (v: unknown): v is Repeat => typeof v === "string" && (REPEATS as readonly string[]).includes(v);

export const REPEAT_LABEL: Record<Repeat, string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };

/** Minutes east of UTC for an IANA zone at a given instant, e.g. America/New_York in July → -240. */
export function zoneOffsetMinutes(timeZone: string, at: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return Math.round((asUtc - at.getTime()) / 60000);
  } catch {
    return 0;
  }
}

/**
 * The k-th occurrence of a series that started at `anchor`, keeping its wall-clock
 * time across daylight-saving changes. Monthly and yearly series that start on a day
 * a month lacks (the 31st, 29 February) fall on that month's last day, and go back
 * to the anchor's day the month after. Without `timeZone`, the browser's own is used.
 */
export function occurrence(anchor: Date, repeat: Repeat, k: number, timeZone?: string): Date {
  const off = (d: Date) => (timeZone ? zoneOffsetMinutes(timeZone, d) : -d.getTimezoneOffset());
  const wall = new Date(anchor.getTime() + off(anchor) * 60000);
  let y = wall.getUTCFullYear();
  let m = wall.getUTCMonth();
  let d = wall.getUTCDate();
  if (repeat === "daily") d += k;
  else if (repeat === "weekly") d += 7 * k;
  else {
    if (repeat === "monthly") m += k;
    else y += k;
    const first = new Date(Date.UTC(y, m, 1));
    y = first.getUTCFullYear();
    m = first.getUTCMonth();
    d = Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
  }
  const wallMs = Date.UTC(y, m, d, wall.getUTCHours(), wall.getUTCMinutes(), wall.getUTCSeconds());
  // The offset depends on the instant being found; two passes settle it.
  let t = wallMs - off(new Date(wallMs)) * 60000;
  t = wallMs - off(new Date(t)) * 60000;
  return new Date(t);
}

const PERIOD_MS: Record<Repeat, number> = { daily: 86_400_000, weekly: 604_800_000, monthly: 2_629_746_000, yearly: 31_556_952_000 };

/** The first occurrence of the series strictly after `after`. */
export function nextOccurrence(anchor: Date, repeat: Repeat, after: Date, timeZone?: string): Date {
  let k = Math.max(0, Math.floor((after.getTime() - anchor.getTime()) / PERIOD_MS[repeat]) - 1);
  let next = occurrence(anchor, repeat, k, timeZone);
  while (next.getTime() <= after.getTime()) next = occurrence(anchor, repeat, ++k, timeZone);
  return next;
}

/** Spots "every day", "weekly", "every monday", "monthly", "every year", "annually"… in a capture. */
export function findRepeat(text: string): { repeat: Repeat; phrase: string } | null {
  const tests: [Repeat, RegExp][] = [
    ["daily", /\b(every\s*day|each day|daily|every (?:morning|evening|night)|nightly)\b/i],
    ["weekly", /\b(every\s*week|each week|weekly|every (?:mon|tues|wednes|thurs|fri|satur|sun)day|on (?:mon|tues|wednes|thurs|fri|satur|sun)days)\b/i],
    ["monthly", /\b(every\s*month|each month|monthly|every \d{1,2}(?:st|nd|rd|th)(?: of the month)?)\b/i],
    ["yearly", /\b(every\s*year|each year|yearly|annually|every anniversary|every birthday)\b/i],
  ];
  // "every other week" and the like aren't supported: better none than a wrong one.
  if (/\bevery (other|second|third|\d+ (days|weeks|months|years))\b/i.test(text)) return null;
  for (const [repeat, re] of tests) {
    const m = text.match(re);
    if (m) return { repeat, phrase: m[0] };
  }
  return null;
}
