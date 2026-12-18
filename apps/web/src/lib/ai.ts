import "server-only";


import { z } from "zod";
import { describeNow, findWhen, parseWhenRange } from "./dates";
import { firstUrl } from "./unfurl";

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
  tags: string[];
  dueAt: Date | null;
  endsAt: Date | null;
  allDay: boolean;
  items: { text: string; done: boolean }[];
  related: { id: string; reason: string }[];
  by: "llm" | "rules";
};

const LooseString = z.preprocess((v) => (v == null ? "" : String(v)), z.string());

const LlmReply = z.object({
  kind: z.preprocess((v) => String(v ?? "note").toLowerCase().trim(), z.string()),
  title: LooseString,
  summary: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional(),
  tags: z.preprocess((v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []), z.array(LooseString)),
  when: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional(),
  items: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(LooseString)).optional(),
  related: z
    .preprocess(
      (v) => (Array.isArray(v) ? v : []),
      z.array(z.object({ id: LooseString, reason: LooseString.optional() }).passthrough()),
    )
    .optional(),
});

export function llmConfigured() {
  return Boolean(process.env.LLM_BASE_URL);
}

function systemPrompt() {
  return `You file short personal captures (things a person texts to themselves) into a second brain.
Reply with ONE JSON object and nothing else. No markdown, no code fences, no commentary.

Fields:
- "kind": one of "note" (a fact or thought to remember), "reminder" (a nudge to do something at a specific time), "event" (something that happens at a time or over a span: a meeting, appointment, dinner, flight, class, party), "task" (a to-do, with or without a deadline), "list" (several items, e.g. groceries), "link" (mainly a URL to read/watch later), "idea" (a creative or business idea).
- "title": 2-7 words, plain, no trailing period.
- "summary": one short sentence, or null if the capture is already short.
- "tags": 1-3 lowercase single-word or hyphenated topics. Strongly prefer reusing the user's existing tags when they fit, so related things cluster together.
- "when": for reminders, events, and tasks with a deadline, the time phrase copied EXACTLY from the capture, including any end time (e.g. "tomorrow at 3pm", "friday 2-4pm", "in 20 minutes", "next friday"). null otherwise.
- "items": for lists, each item as a short string. [] otherwise.
- "related": up to 3 of the user's recent captures that are clearly about the same thing, as {"id": "...", "reason": "3-6 words"}. [] if none. Only use ids from the list given.`;
}

function userPrompt(input: SortInput) {
  const recent = input.recent.length
    ? input.recent.map((r) => `${r.id} | ${r.title}`).join("\n")
    : "(none yet)";
  return `Current time for the user: ${describeNow(input.timeZone, input.now)} (${input.timeZone})
Existing tags: ${input.existingTags.length ? input.existingTags.join(", ") : "(none yet)"}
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

async function callLlm(input: SortInput): Promise<string> {
  const base = process.env.LLM_BASE_URL!.replace(/\/+$/, "");
  const body: Record<string, unknown> = {
    model: process.env.LLM_MODEL || "auto",
    temperature: 0.2,
    max_tokens: 600,
    messages: [
      { role: "system", content: systemPrompt() },
      { role: "user", content: userPrompt(input) },
    ],
  };
  if (process.env.LLM_JSON_MODE === "true") body.response_format = { type: "json_object" };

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

function titleFrom(text: string, timePhrase?: string) {
  let t = text.replace(/https?:\/\/\S+/g, "").replace(/#[\p{L}\p{N}_-]+/gu, "");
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
  const when = findWhen(text, input.timeZone, input.now);
  const remindWords = /\b(remind|don'?t forget|remember to|at \d|tomorrow|tonight|next week|appointment|meeting|deadline|due)\b/i.test(text);

  let kind: Kind = "note";
  let items: { text: string; done: boolean }[] = [];
  if (bulletLines.length >= 2 || (/^(buy|groceries|shopping|list)\b/i.test(text) && text.includes(","))) {
    kind = "list";
    const raw = bulletLines.length >= 2 ? bulletLines : text.replace(/^[^:]*:/, "").split(",");
    items = raw.map((l) => ({ text: l.replace(/^([-*•]|\d+[.)])\s+/, "").trim(), done: false })).filter((i) => i.text);
  } else if (when?.date && (when.end || /\b(meeting|appointment|dinner|lunch|breakfast|party|interview|flight|class|lecture|session|concert|wedding|gig|match|game|call with|meet with)\b/i.test(text))) {
    kind = "event";
  } else if (when?.date && (remindWords || /^(call|email|text|meet|pay|book|send|pick up)\b/i.test(text))) {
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
          : titleFrom(text, kind === "reminder" || kind === "event" ? when?.phrase : undefined),
    summary: null,
    tags: cleanTags([...hashtags, ...reused, ...(hashtags.length || reused.length ? [] : [kind === "note" ? "inbox" : `${kind}s`])].filter((t) => t)),
    dueAt: kind === "reminder" || kind === "event" || kind === "task" ? (when?.date ?? null) : null,
    endsAt: kind === "event" ? (when?.end ?? null) : null,
    allDay: (kind === "reminder" || kind === "event" || kind === "task") && Boolean(when?.allDay),
    items,
    related: [],
    by: "rules",
  };
}

export async function sortCapture(input: SortInput): Promise<SortResult> {
  const fallback = sortWithRules(input);
  if (!llmConfigured()) return fallback;

  try {
    const parsed = LlmReply.parse(extractJson(await callLlm(input)));
    const kind = (KINDS as readonly string[]).includes(parsed.kind) ? (parsed.kind as Kind) : fallback.kind;
    const recentIds = new Set(input.recent.map((r) => r.id));

    // Never trust the model with date arithmetic: it copies the phrase, chrono resolves it.
    let when: { start: Date; end: Date | null; allDay: boolean } | null = null;
    if (kind === "reminder" || kind === "event" || kind === "task") {
      when = (parsed.when && parseWhenRange(parsed.when, input.timeZone, input.now)) || null;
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
      kind: (kind === "reminder" || kind === "event") && !dueAt ? "task" : kind,
      title: (parsed.title.trim() || fallback.title).replace(/[.]+$/, "").slice(0, 80),
      summary: parsed.summary?.trim().slice(0, 240) || null,
      tags: cleanTags(parsed.tags).length ? cleanTags(parsed.tags) : fallback.tags,
      dueAt,
      endsAt: kind === "event" ? (when?.end ?? null) : null,
      allDay: when?.allDay ?? false,
      items: items.length ? items : kind === "list" ? fallback.items : [],
      related: (parsed.related ?? [])
        .filter((r) => recentIds.has(r.id))
        .slice(0, 3)
        .map((r) => ({ id: r.id, reason: (r.reason ?? "").slice(0, 60) })),
      by: "llm",
    };
  } catch (err) {
    console.warn("[mindchunk] LLM sort failed, using rules:", (err as Error).message);
    return fallback;
  }
}
