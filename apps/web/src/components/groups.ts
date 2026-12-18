import type { Chunk } from "./useChunks";

export type Group = { key: string; tag: string | null; chunks: Chunk[] };

/**
 * Captures that share their main (first) tag, the one that also places them on the
 * map, are grouped together, most recently active group first. Tags with a single
 * capture, and untagged ones, come last as loose cards (a group with no tag).
 */
export function groupByTag(chunks: Chunk[]): Group[] {
  const by = new Map<string, Chunk[]>();
  for (const c of chunks) {
    const t = c.tags[0] ?? "";
    by.set(t, [...(by.get(t) ?? []), c]);
  }
  const groups: Group[] = [];
  const loose: Chunk[] = [];
  for (const [t, cs] of by) {
    if (t && cs.length >= 2) groups.push({ key: t, tag: t, chunks: cs });
    else loose.push(...cs);
  }
  // Chunks arrive newest first, so a group's first chunk is its latest.
  groups.sort((a, b) => b.chunks[0].created_at.localeCompare(a.chunks[0].created_at));
  if (loose.length) groups.push({ key: "", tag: null, chunks: loose.sort((a, b) => b.created_at.localeCompare(a.created_at)) });
  return groups;
}

/** Lowercase, dashes for spaces, letters and digits only: the same shape the server's tags have. */
export function cleanTag(t: string): string {
  return t.toLowerCase().replace(/^#/, "").trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 24);
}

/** The tag list with `tag` moved (or added) to the front, which puts the chunk in that tag's group. */
export function withFront(tags: string[], tag: string): string[] {
  return [tag, ...tags.filter((t) => t !== tag)].slice(0, 8);
}

/** A name to suggest when two loose cards are dropped together. */
export function suggestTag(a: Chunk, b: Chunk): string {
  return a.tags.find((t) => b.tags.includes(t)) ?? b.tags[0] ?? a.tags[0] ?? "";
}


/** Tags that currently form a group (their chunks' main tag, shared by two or more). */
export function groupTagsOf(chunks: Chunk[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of chunks) if (c.tags[0]) m.set(c.tags[0], (m.get(c.tags[0]) ?? 0) + 1);
  for (const [t, n] of m) if (n < 2) m.delete(t);
  return m;
}

/** New tag list that takes a chunk out of its group, leading with a tag that has no group of its own. */
export function leaveGroupTags(c: Chunk, groups: Map<string, number> | Set<string>): string[] {
  const from = c.tags[0];
  const rest = c.tags.filter((t) => t !== from);
  const lead = rest.find((t) => !groups.has(t));
  return lead ? withFront(rest, lead) : rest;
}
