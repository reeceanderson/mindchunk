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

/**
 * Parses a time phrase ("tomorrow at 3pm", "in 20 minutes", "friday") relative to now
 * in the user's zone. Returns null if nothing parses. Phrases with a day but no time
 * default to 09:00, and dates in the past roll forward.
 */
export function parseWhen(text: string, timeZone: string, now = new Date()): Date | null {
  const ref = { instant: now, timezone: zoneOffsetMinutes(timeZone, now) };
  const results = chrono.parse(text, ref, { forwardDate: true });
  const first = results[0];
  if (!first) return null;
  const date = first.start.date();
  // chrono puts a bare day at noon; "tonight" or "this evening" carry their own implied hour, so keep those.
  if (first.start.isCertain("hour") || first.start.get("hour") !== 12) return date;
  // A day without a time ("friday") means 09:00 that day in the user's zone.
  const offset = zoneOffsetMinutes(timeZone, date);
  const local = new Date(date.getTime() + offset * 60000);
  const nine = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 9, 0) - offset * 60000;
  return new Date(nine);
}

/** Finds the time phrase inside free text, if any: { phrase, date }. */
export function findWhen(text: string, timeZone: string, now = new Date()) {
  const ref = { instant: now, timezone: zoneOffsetMinutes(timeZone, now) };
  const first = chrono.parse(text, ref, { forwardDate: true })[0];
  if (!first) return null;
  return { phrase: first.text, date: parseWhen(first.text, timeZone, now) };
}
