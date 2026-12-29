import "server-only";


import { z } from "zod";
import { describeNow, findWhen, parseWhenRange } from "./dates";
import { firstUrl } from "./unfurl";
import { findRepeat, isRepeat, zoneOffsetMinutes, type Repeat } from "./repeat";

/**
 * AI sorting through any OpenAI-compatible chat endpoint
 * (freellmapi, LiteLLM, Ollama, LM Studio, vLLM, OpenRouter…).
 *
 *   LLM_BASE_URL   e.g. http://192.168.1.20:8080/v1   (required to enable AI)
 *   LLM_API_KEY    optional bearer token
 *   LLM_MODEL      model name the endpoint expects (default "auto")
 *   LLM_JSON_MODE  "true" to send response_format: {type: "json_object"}
 *                  (leave off if your aggregator routes to models that reject it)
 *   LLM_TIMEOUT_MS default 45000
 *
 * Free/aggregated models vary a lot, so the reply is parsed leniently, validated
 * with zod, and any failure falls back to the rule-based sorter below.
 */

export const KINDS = ["note", "reminder", "event", "task", "list", "link", "idea"] as const;
export type Kind = (typeof KINDS)[number];

export type SortInput = {
  text: string;
  timeZone: string;
  existingTags: string[];
  recent: { id: string; title: string }[];
  now?: Date;
};

export type SortResult = {
  kind: Kind;
  title: string;
  summary: string | null;
  /** The idea behind the capture, in a sentence or two, written by the AI. */
  description: string | null;
  tags: string[];
  dueAt: Date | null;
  endsAt: Date | null;
  allDay: boolean;
  /** Set when the capture says it recurs ("every monday", "monthly"). */
  repeat: Repeat | null;
  items: { text: string; done: boolean }[];
  related: { id: string; reason: string }[];
  /** A recent capture this one is a subtask (step, part) of. */
  parent: string | null;
  by: "llm" | "rules";
};

const LooseString = z.preprocess((v) => (v == null ? "" : String(v)), z.string());

const LlmReply = z.object({
  kind: z.preprocess((v) => String(v ?? "note").toLowerCase().trim(), z.string()),
  title: LooseString,
  summary: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional(),
  description: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional(),
  tags: z.preprocess((v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []), z.array(LooseString)),
  when: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional(),
  repeat: z.preprocess((v) => (v == null ? null : String(v).toLowerCase().trim()), z.string().nullable()).optional(),
  items: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(LooseString)).optional(),
  related: z
    .preprocess(
      (v) => (Array.isArray(v) ? v : []),
      z.array(z.object({ id: LooseString, reason: LooseString.optional() }).passthrough()),
    )
    .optional(),
  parent: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional(),
});

export function llmConfigured() {
  return Boolean(process.env.LLM_BASE_URL);
}

const DESCRIPTION_RULE = `1-2 sentences (at most 40 words) on the idea behind the capture: what it is about and why the person most likely saved it, addressed to them ("You want to…", "A reminder to…"). Add context they would find useful; never just repeat the title or the text.`;

function systemPrompt() {
  return `You file short personal captures (things a person texts to themselves) into a second brain.
Reply with ONE JSON object and nothing else. No markdown, no code fences, no commentary.

Fields:
- "kind": one of "note" (a fact or thought to remember), "reminder" (a nudge to do something at a specific time), "event" (something that happens at a time or over a span: a meeting, appointment, dinner, flight, class, party), "task" (a to-do, with or without a deadline), "list" (several items, e.g. groceries), "link" (mainly a URL to read/watch later), "idea" (a creative or business idea).
- "title": 2-7 words, plain, no trailing period.
- "summary": one short sentence, or null if the capture is already short.
- "description": ${DESCRIPTION_RULE}
- "when": for reminders, events, and tasks with a deadline, the time phrase copied EXACTLY from the capture, including any end time (e.g. "tomorrow at 3pm", "friday 2-4pm", "in 20 minutes", "next friday"). null otherwise.
- "repeat": "daily", "weekly", "monthly" or "yearly" when the capture says it recurs ("every day", "each monday", "monthly", "every year", a birthday), else null. "when" then holds the first time, e.g. "every monday at 9am" → "when": "monday at 9am".
- "items": for lists, each item as a short string. [] otherwise.
- "related": up to 3 of the user's recent captures that are clearly about the same thing, as {"id": "...", "reason": "3-6 words"}. [] if none. Only use ids from the list given.
- "parent": the id of ONE recent capture when this capture is a subtask, step or part of it: the person says so ("subtask of the trip plan", "step for the website redesign", "add to garage cleanout: sort the screws", "under kitchen reno: get quotes") or it is plainly one piece of a bigger task or project listed there. Then "title" names just this piece, without the parent's name. null otherwise; never guess. Only use ids from the list given.`;
}

function userPrompt(input: SortInput) {
  const recent = input.recent.length
    ? input.recent.map((r) => `${r.id} | ${r.title}`).join("\n")
    : "(none yet)";
  return `Current time for the user: ${describeNow(input.timeZone, input.now)} (${input.timeZone})
Recent captures (id | title):
${recent}

Capture to file:
"""
${input.text}
"""`;
}

/** Pulls the first balanced JSON object out of a model reply (handles fences, preambles, trailing chatter). */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  if (start < 0) throw new Error("no JSON object in reply");
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(cleaned.slice(start, i + 1));
  }
  throw new Error("unterminated JSON object in reply");
}

type Message = { role: "system" | "user"; content: string };

async function callLlm(messages: Message[], { json = true, maxTokens = 600 } = {}): Promise<string> {
  const base = process.env.LLM_BASE_URL!.replace(/\/+$/, "");
  const body: Record<string, unknown> = {
    model: process.env.LLM_MODEL || "auto",
    temperature: 0.2,
    max_tokens: maxTokens,
    messages,
  };
  if (json && process.env.LLM_JSON_MODE === "true") body.response_format = { type: "json_object" };

  const url = `${base}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    // A followed redirect turns this POST into a GET, which servers answer with a
    // confusing "Cannot GET". Stop and say where it pointed instead.
    redirect: "manual",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.LLM_API_KEY ? { Authorization: `Bearer ${process.env.LLM_API_KEY}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Number(process.env.LLM_TIMEOUT_MS) || 45_000),
  });
  if (res.status >= 300 && res.status < 400) {
    const to = res.headers.get("location");
    throw new Error(`LLM endpoint ${url} redirects (${res.status}) to ${to ?? "?"}. Set LLM_BASE_URL to the address it redirects to (for example https:// instead of http://).`);
  }
  if (!res.ok) {
    // Error pages are often HTML: keep just their text.
    const text = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    const hint = res.status === 404 ? " Check LLM_BASE_URL: it should be the base that ends in /v1, without /chat/completions." : "";
    throw new Error(`LLM endpoint ${url} answered ${res.status}: ${text}.${hint}`);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("LLM reply had no content");
  return content;
}

function cleanTags(tags: string[]): string[] {
  const out = new Set<string>();
  for (const t of tags) {
    const tag = t
      .toLowerCase()
      .replace(/^#/, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9\-]/g, "")
      .slice(0, 24);
    if (tag) out.add(tag);
    if (out.size >= 3) break;
  }
  return [...out];
}

/** Labels that say nothing about the subject; topics replace them. */
const GENERIC_TAGS = new Set([
  "inbox", "note", "notes", "misc", "miscellaneous", "general", "other", "others", "stuff", "random", "thought", "thoughts",
  "reminder", "reminders", "task", "tasks", "todo", "todos", "event", "events", "list", "lists", "link", "links", "idea", "ideas",
]);

/** Keyword hints for common subjects, used when the AI is unavailable or vague. */
const TOPICS: [string, RegExp][] = [
  ["work", /\b(work|office|meeting|boss|client|clients|project|deadline|report|presentation|colleague|manager|standup|interview|invoice|slack)\b/i],
  ["health", /\b(doctor|dentist|gp|hospital|clinic|medicine|meds|pills?|prescription|therapy|therapist|vaccine|sick|health|physio)\b/i],
  ["fitness", /\b(gym|run|running|workout|exercise|yoga|swim|swimming|cycling|bike|hike|hiking|stretch|training|pilates)\b/i],
  ["food", /\b(recipe|cook|cooking|dinner|lunch|breakfast|restaurant|meal|bake|baking|food|coffee|brunch)\b/i],
  ["shopping", /\b(buy|groceries|grocery|shop|shopping|order|amazon|store|supermarket)\b/i],
  ["finance", /\b(pay|bill|bills|rent|bank|tax|taxes|budget|money|salary|insurance|mortgage|loan|savings|invest|investing)\b/i],
  ["home", /\b(house|home|clean|cleaning|laundry|garden|gardening|kitchen|repair|plumber|furniture|decorate|landlord|bins?)\b/i],
  ["family", /\b(mum|mom|dad|mother|father|sister|brother|grandma|grandpa|nan|kids?|son|daughter|wife|husband|family|parents)\b/i],
  ["friends", /\b(friends?|party|catch up|hang out|mate|mates)\b/i],
  ["travel", /\b(flight|trip|travel|hotel|airport|holiday|vacation|passport|visa|train|airbnb|packing)\b/i],
  ["learning", /\b(learn|learning|course|study|studying|class|lecture|exam|homework|tutorial|lesson)\b/i],
  ["reading", /\b(read|reading|book|books|novel|article|kindle)\b/i],
  ["watching", /\b(watch|movie|film|series|show|netflix|youtube|documentary|episode)\b/i],
  ["music", /\b(song|songs|album|playlist|spotify|music|band|concert|gig|guitar|piano)\b/i],
  ["podcast", /\b(podcast|podcasts)\b/i],
  ["tech", /\b(code|coding|app|software|bug|server|deploy|api|computer|laptop|website|github|database|script)\b/i],
  ["design", /\b(logo|design|sketch|figma|font|colou?rs?|brand|branding|mockup|illustration)\b/i],
  ["car", /\b(car|mot|tyres?|tires?|fuel|petrol|garage|oil change)\b/i],
  ["accounts", /\b(password|passwords|wifi|login|log in|account|accounts|pin code|2fa)\b/i],
  ["energy", /\b(solar|electric|electricity|energy|boiler|heating|heat pump|gas bill)\b/i],
  ["pets", /\b(dog|cat|vet|pet|pets|puppy|kitten)\b/i],
  ["birthdays", /\b(birthday|birthdays|anniversary|gift|present)\b/i],
];

const STOPWORDS = new Set(
  ("the a an and or but if then of to in on at by for with from into about over under this that these those it its is are was were be been " +
    "i me my we our you your he she they them his her their remind remember dont forget need needs want wants should must could would " +
    "get got make made do does did done go going have has had just maybe also really very some any more most next last today tomorrow " +
    "tonight morning evening week month year monday tuesday wednesday thursday friday saturday sunday plan check look think try call email " +
    "text send book pick write note thing things something test idea ideas todo task what when where which who why how " +
    "every each daily weekly monthly yearly annually nightly day days week weeks month months year years").split(" "),
);

/** Guesses 1-2 subject tags from the words of a capture, in the order they appear. */
export function guessTopics(text: string): string[] {
  const clean = text.replace(/https?:\/\/\S+/g, " ");
  const hits = TOPICS.map(([tag, re]) => ({ tag, at: clean.search(re) }))
    .filter((h) => h.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((h) => h.tag);
  if (hits.length) return hits.slice(0, 2);
  // No known subject: fall back to the capture's most telling word (the last
  // substantial non-filler word, which in short notes is usually the noun).
  // Whole words only, so a word glued to digits (a password, a code) is never used.
  const words = clean.toLowerCase().split(/[^a-z0-9'-]+/).filter((w) => /^[a-z][a-z'-]{3,}$/.test(w));
  const pick = words.filter((w) => !STOPWORDS.has(w) && !/ly$/.test(w)).pop();
  return pick ? [pick.replace(/'s$/, "")] : [];
}

const subjectTags = (tags: string[]) => tags.filter((t) => !GENERIC_TAGS.has(t));

function titleFrom(text: string, timePhrase?: string) {
  let t = text.replace(/https?:\/\/\S+/g, "").replace(/#([\p{L}\p{N}_-]+)/gu, "$1");
  if (timePhrase) t = t.replace(timePhrase, " ");
  t = t.replace(/^\s*to\s+/i, "");
  t = t.replace(/^\s*(please\s+)?(remind me( to)?|don'?t forget( to)?|remember to|todo:?|to do:?|idea:?)\s*/i, "");
  t = t.replace(/^\s*to\s+/i, "").replace(/\s+(to|at|on|by)\s*$/i, "").replace(/\s{2,}/g, " ");
  const firstLine = t.split("\n").find((l) => l.trim()) ?? text;
  const words = firstLine.replace(/^[-*•\s]+/, "").trim().split(/\s+/).slice(0, 7).join(" ");
  const out = (words || "Untitled").replace(/[.!?,;:]+$/, "").slice(0, 80);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** The deterministic sorter: used when no LLM is configured or the LLM call fails. */
export function sortWithRules(input: SortInput): SortResult {
  const text = input.text.trim();
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const bulletLines = lines.filter((l) => /^([-*•]|\d+[.)])\s+/.test(l));
  const hashtags = [...text.matchAll(/#([\p{L}\p{N}_-]+)/gu)].map((m) => m[1]);
  const url = firstUrl(text);
  const repeat = findRepeat(text);
  // "every monday at 9" reads as "monday at 9" for the first time; "on the 1st" is handled in withRepeat.
  const unrepeated = repeat ? text.replace(repeat.repeat === "monthly" ? MONTH_DAY : /$^/, " ") : text;
  const bare = repeat?.phrase.replace(/^(every|each)\s*/i, "") ?? "";
  const timed = repeat ? unrepeated.replace(repeat.phrase, bare) : text;
  const when = findWhen(timed, input.timeZone, input.now);
  const remindWords = /\b(remind|don'?t forget|remember to|at \d|tomorrow|tonight|next week|appointment|meeting|deadline|due)\b/i.test(text);

  let kind: Kind = "note";
  let items: { text: string; done: boolean }[] = [];
  if (bulletLines.length >= 2 || (/^(buy|groceries|shopping|list)\b/i.test(text) && text.includes(","))) {
    kind = "list";
    const raw = bulletLines.length >= 2 ? bulletLines : text.replace(/^[^:]*:/, "").split(",");
    items = raw.map((l) => ({ text: l.replace(/^([-*•]|\d+[.)])\s+/, "").trim(), done: false })).filter((i) => i.text);
  } else if (when?.date && (when.end || /\b(meeting|appointment|dinner|lunch|breakfast|party|interview|flight|class|lecture|session|concert|wedding|gig|match|game|call with|meet with)\b/i.test(text))) {
    kind = "event";
  } else if (repeat || (when?.date && (remindWords || /^(call|email|text|meet|pay|book|send|pick up)\b/i.test(text)))) {
    kind = "reminder";
  } else if (url && text.replace(url, "").trim().length < 40) {
    kind = "link";
  } else if (/^(todo|to do|task)\b|^(call|email|buy|book|pay|fix|send)\b/i.test(text)) {
    kind = "task";
  } else if (/^idea\b|\bwhat if\b/i.test(text)) {
    kind = "idea";
  }

  const lower = text.toLowerCase();
  const reused = input.existingTags.filter((t) => lower.includes(t.replace(/-/g, " ")) || lower.includes(t));

  return {
    kind,
    title:
      kind === "link" && !text.replace(url ?? "", "").trim()
        ? "Saved link"
        : kind === "list" && bulletLines.length >= 2 && /^([-*•]|\d+[.)])\s+/.test(lines[0])
          ? `${items.slice(0, 2).map((i) => i.text).join(", ")}${items.length > 2 ? "…" : ""}`
          : titleFrom(
              repeat ? unrepeated.replace(repeat.phrase, " ") : text,
              repeat ? when?.phrase.replace(bare, " ").trim() : kind === "reminder" || kind === "event" ? when?.phrase : undefined,
            ),
    summary: null,
    description: null,
    // Your own hashtags first, then matching existing tags, then a guessed subject;
    // "inbox" only when there is nothing at all to go on.
    tags: (() => {
      const own = cleanTags([...hashtags, ...subjectTags(reused)]);
      const tags = own.length ? own : cleanTags(guessTopics(text));
      return tags.length ? tags : ["inbox"];
    })(),
    dueAt: kind === "reminder" || kind === "event" || kind === "task" ? (when?.date ?? null) : null,
    endsAt: kind === "event" ? (when?.end ?? null) : null,
    allDay: (kind === "reminder" || kind === "event" || kind === "task") && Boolean(when?.allDay),
    repeat: repeat?.repeat ?? null,
    items,
    related: [],
    parent: null,
    by: "rules",
  };
}

/**
 * Sorts a capture. Tags are never invented: a capture gets one only from a "#tag" at the
 * start ("#education remind me to…") or straight after a pasted link
 * ("https://… #recipes for sunday"), and that tag is taken off the text first.
 */
export async function sortCapture(input: SortInput): Promise<SortResult> {
  const lead = leadingTag(input.text);
  let text = lead ? lead.rest || input.text : input.text;
  // "subtask of X: …" / "add to X: …" names the parent outright: no need to ask the AI.
  const named = findParent(text, input.recent);
  if (named) text = named.rest;
  const sorted = withRepeat(await sortOnce({ ...input, text }), { ...input, text });
  return { ...sorted, tags: lead ? cleanTags([lead.tag]) : [], parent: named?.id ?? sorted.parent };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * A parent named in the text, matched against recent captures by title:
 * "subtask of trip plan: book the hotel", "book the hotel (step for trip plan)",
 * "add to trip plan: book the hotel", "under trip plan: book the hotel".
 */
export function findParent(text: string, recent: { id: string; title: string }[]): { id: string; rest: string } | null {
  const t = text.trim();
  const patterns: [RegExp, number, number][] = [
    [/^(?:a\s+)?(?:sub-?task|step|part)\s+(?:of|for)\s+(?:the\s+|my\s+)?([\s\S]+?)\s*[:–—-]\s+([\s\S]+)$/i, 1, 2],
    [/^(?:add(?:\s+this)?\s+to|under)\s+(?:the\s+|my\s+)?([\s\S]+?)\s*:\s*([\s\S]+)$/i, 1, 2],
    [/^([\s\S]+?)[\s,(]+(?:as\s+a\s+)?(?:sub-?task|step|part)\s+(?:of|for)\s+(?:the\s+|my\s+)?([\s\S]+?)\)?\s*$/i, 2, 1],
  ];
  for (const [re, nameAt, restAt] of patterns) {
    const m = t.match(re);
    if (!m) continue;
    const name = norm(m[nameAt]);
    if (name.length < 3) continue;
    let best: { id: string; score: number } | null = null;
    for (const r of recent) {
      const title = norm(r.title);
      if (!title) continue;
      // The name you gave has to be most of the title ("lisbon trip" for "Plan the Lisbon trip"), not one word of it.
      const score = title === name ? 3 : title.includes(name) && name.length >= title.length * 0.5 ? 2 : name.includes(title) && title.length >= 4 ? 1 : 0;
      if (score && (!best || score > best.score)) best = { id: r.id, score };
    }
    if (best) return { id: best.id, rest: m[restAt].trim() };
  }
  return null;
}

/**
 * The capture's group tag and the text without it: "#education remind me…" → "education",
 * also when the tag comes right after a link ("https://… #recipes for sunday").
 */
export function leadingTag(text: string): { tag: string; rest: string } | null {
  const t = text.trim();
  const m = t.match(/(^|https?:\/\/\S+\s+)#([\p{L}\p{N}_-]+)(?=\s|$)/u);
  if (!m || m.index === undefined) return null;
  // At the start, or after a link that is itself at the start or follows other words.
  const rest = (t.slice(0, m.index) + m[1] + t.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
  return { tag: m[2], rest };
}

const FILLER = /^(check|out|this|that|it|read|watch|listen|look|see|later|to|at|save|saved|for|me|cool|interesting|nice|link|here|a|the|please|pls|later!*|[^\p{L}\p{N}]+)$/iu;

/**
 * What you wrote besides links, the group tag and filler like "check this out" or
 * "watch later": empty when the page's own title should name the card.
 */
export function ownWords(text: string): string {
  const lead = leadingTag(text);
  const words = (lead ? lead.rest : text).replace(/https?:\/\/\S+/g, " ").split(/\s+/).filter(Boolean);
  return words.every((w) => FILLER.test(w)) ? "" : words.join(" ");
}

/**
 * A repeating capture is a reminder (or keeps its event, task or list kind) and needs
 * a first time: without one it starts at the next 9:00 in the user's zone.
 */
function withRepeat(r: SortResult, input: SortInput): SortResult {
  if (!r.repeat) return r;
  const kind = ["reminder", "event", "task", "list"].includes(r.kind) ? r.kind : "reminder";
  const now = input.now ?? new Date();
  const off = zoneOffsetMinutes(input.timeZone, now);
  const wall = new Date(now.getTime() + off * 60000);
  // "every month on the 1st", "monthly on the 15th": that day, at the time given or 9:00.
  const day = r.repeat === "monthly" ? Number(input.text.match(MONTH_DAY)?.[1]) : NaN;
  if (day >= 1 && day <= 31) {
    const at = r.dueAt ? new Date(r.dueAt.getTime() + zoneOffsetMinutes(input.timeZone, r.dueAt) * 60000) : null;
    const [h, m] = at ? [at.getUTCHours(), at.getUTCMinutes()] : [9, 0];
    for (let i = 0; i < 3; i++) {
      const y = wall.getUTCFullYear();
      const mo = wall.getUTCMonth() + i;
      const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
      const t = Date.UTC(y, mo, Math.min(day, last), h, m) - off * 60000;
      if (t > now.getTime()) return { ...r, kind, dueAt: new Date(t), endsAt: null, allDay: false };
    }
  }
  if (r.dueAt) return { ...r, kind };
  let nine = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), 9) - off * 60000;
  if (nine <= now.getTime()) nine += 86_400_000;
  return { ...r, kind, dueAt: new Date(nine), endsAt: null, allDay: false };
}

const MONTH_DAY = /\b(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)(?:\s+of\s+(?:the|each|every)\s+month)?\b/i;

async function sortOnce(input: SortInput): Promise<SortResult> {
  const fallback = sortWithRules(input);
  if (!llmConfigured()) return fallback;

  try {
    const reply = await callLlm([
      { role: "system", content: systemPrompt() },
      { role: "user", content: userPrompt(input) },
    ]);
    const parsed = LlmReply.parse(extractJson(reply));
    const repeat = isRepeat(parsed.repeat) ? parsed.repeat : fallback.repeat;
    const named = (KINDS as readonly string[]).includes(parsed.kind) ? (parsed.kind as Kind) : fallback.kind;
    const kind: Kind = repeat && !["reminder", "event", "task", "list"].includes(named) ? "reminder" : named;
    const recentIds = new Set(input.recent.map((r) => r.id));

    // Never trust the model with date arithmetic: it copies the phrase, chrono resolves it.
    let when: { start: Date; end: Date | null; allDay: boolean } | null = null;
    if (kind === "reminder" || kind === "event" || kind === "task" || repeat) {
      const phrase = parsed.when?.replace(/^\s*(every|each)\s+/i, "");
      when = (phrase && parseWhenRange(phrase, input.timeZone, input.now)) || null;
      if (!when && kind !== "task") {
        const found = findWhen(input.text, input.timeZone, input.now);
        if (found) when = { start: found.date, end: found.end, allDay: found.allDay };
      }
    }
    const dueAt = when?.start ?? null;

    const items =
      kind === "list"
        ? (parsed.items ?? []).map((t) => ({ text: t.trim(), done: false })).filter((i) => i.text).slice(0, 50)
        : [];

    return {
      kind: (kind === "reminder" || kind === "event") && !dueAt && !repeat ? "task" : kind,
      title: (parsed.title.trim() || fallback.title).replace(/[.]+$/, "").slice(0, 80),
      summary: parsed.summary?.trim().slice(0, 240) || null,
      description: parsed.description?.trim().slice(0, 320) || null,
      // A model that only manages generic labels ("misc", "notes") gets the rules' subject guess instead.
      tags: subjectTags(cleanTags(parsed.tags)).length ? subjectTags(cleanTags(parsed.tags)) : fallback.tags,
      dueAt,
      endsAt: kind === "event" ? (when?.end ?? null) : null,
      allDay: when?.allDay ?? false,
      repeat,
      items: items.length ? items : kind === "list" ? fallback.items : [],
      related: (parsed.related ?? [])
        .filter((r) => recentIds.has(r.id))
        .slice(0, 3)
        .map((r) => ({ id: r.id, reason: (r.reason ?? "").slice(0, 60) })),
      parent: parsed.parent && recentIds.has(parsed.parent) ? parsed.parent : null,
      by: "llm",
    };
  } catch (err) {
    console.warn("[mindchunk] LLM sort failed, using rules:", (err as Error).message);
    return fallback;
  }
}

/**
 * Writes just the description for a capture that doesn't have one yet (older captures,
 * or ones whose text changed). Plain text back, no JSON.
 */
export async function describeCapture(c: { text: string; title: string | null; kind: string }): Promise<string> {
  if (!llmConfigured()) throw new Error("No AI endpoint is set up (LLM_BASE_URL).");
  const reply = await callLlm(
    [
      {
        role: "system",
        content: `You describe short personal captures (things a person texts to themselves) in their second brain. Reply with the description only: plain text, no quotes, no labels, no markdown. ${DESCRIPTION_RULE}`,
      },
      { role: "user", content: `Kind: ${c.kind}\nTitle: ${c.title ?? "(none)"}\nWhat they sent:\n"""\n${c.text}\n"""` },
    ],
    { json: false, maxTokens: 200 },
  );
  const text = reply
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^\s*(description|summary)\s*:\s*/i, "")
    .trim()
    .replace(/^["'“]+|["'”]+$/g, "")
    .trim();
  if (!text) throw new Error("The AI sent back an empty description");
  return text.slice(0, 320);
}
