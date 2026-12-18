import * as chrono from "chrono-node";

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

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "Thursday, 17 December 2026, 14:05" in the user's zone, for prompts. */
export function describeNow(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
}

export type When = { start: Date; end: Date | null; allDay: boolean };

/** Moves an instant to a wall-clock time on the same local day in `timeZone`. */
function atLocalTime(date: Date, timeZone: string, hour: number, minute = 0) {
  const offset = zoneOffsetMinutes(timeZone, date);
  const local = new Date(date.getTime() + offset * 60000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, minute) - offset * 60000);
}

function toWhen(result: chrono.ParsedResult, timeZone: string): When {
  const start = result.start.date();
  // chrono puts a bare day at noon; "tonight" or "this evening" carry their own implied hour, so keep those.
  const timed = result.start.isCertain("hour") || result.start.get("hour") !== 12;
  if (!timed) {
    // A day without a time ("friday") is an all-day item. It's stored at 09:00 local,
    // which is also when its reminder goes out.
    const endDay = result.end && !result.end.isCertain("hour") ? atLocalTime(result.end.date(), timeZone, 9) : null;
    return { start: atLocalTime(start, timeZone, 9), end: endDay, allDay: true };
  }
  let end = result.end?.date() ?? null;
  if (end && end <= start) end = new Date(end.getTime() + 86_400_000); // "10pm-1am"
  return { start, end, allDay: false };
}

/**
 * Parses a time phrase ("tomorrow at 3pm", "friday 2-3pm", "in 20 minutes", "next monday")
 * relative to now in the user's zone. Returns null if nothing parses; dates in the past roll forward.
 */
export function parseWhenRange(text: string, timeZone: string, now = new Date()): When | null {
  const ref = { instant: now, timezone: zoneOffsetMinutes(timeZone, now) };
  const first = chrono.parse(text, ref, { forwardDate: true })[0];
  return first ? toWhen(first, timeZone) : null;
}

/** Like parseWhenRange, but only the start. */
export function parseWhen(text: string, timeZone: string, now = new Date()): Date | null {
  return parseWhenRange(text, timeZone, now)?.start ?? null;
}

/**
 * Words chrono reads as times that, on their own, are almost always just words:
 * "movie night", "evening walk", "sun cream", "a second brain", "right now".
 * With more around them ("tonight", "this evening", "tomorrow morning", "sunday",
 * "in a second") the match is longer, so it is kept.
 */
const WEAK_TIME_WORDS = new Set([
  "morning", "afternoon", "evening", "night", "noon", "midnight",
  "now", "second", "a second", "minute", "a minute", "today",
  "sun", "mon", "tue", "wed", "thu", "fri", "sat",
]);

/** Finds the time phrase inside free text, if any. */
export function findWhen(text: string, timeZone: string, now = new Date()) {
  const ref = { instant: now, timezone: zoneOffsetMinutes(timeZone, now) };
  const first = chrono
    .parse(text, ref, { forwardDate: true })
    .find((r) => !WEAK_TIME_WORDS.has(r.text.toLowerCase().trim()));
  if (!first) return null;
  const w = toWhen(first, timeZone);
  return { phrase: first.text, date: w.start, end: w.end, allDay: w.allDay };
}
