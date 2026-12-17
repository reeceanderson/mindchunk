import type { Chunk } from "./useChunks";

export const CHUNK_W = 220;
export const INBOX = "inbox";

export type Placed = { x: number; y: number };

export type MapLayout = {
  tags: { tag: string; count: number; pos: Placed; angle: number }[];
  chunkPos: Map<string, Placed>;
  primaryTag: Map<string, string>;
};

export const primaryTagOf = (c: Chunk) => c.tags[0] ?? INBOX;

/**
 * Radial layout: you in the middle, each tag on a ring around you, and each tag's
 * chunks in a three-wide column running outward from it. Deterministic, so the
 * map doesn't jump around between refreshes. Anything the user dragged keeps its
 * saved position (chunks on the server, tags in localStorage).
 */
export function layoutMap(chunks: Chunk[], tagOverrides: Record<string, Placed>): MapLayout {
  const groups = new Map<string, Chunk[]>();
  for (const c of chunks) {
    const t = primaryTagOf(c);
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t)!.push(c);
  }

  // Biggest clusters first, so they get the prime spots around the hub.
  const order = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

  // Each tag's chunks stack outward along its spoke, one to three cards wide.
  // A tag gets a slice of the circle in proportion to how wide its stack is.
  const colsOf = (count: number) => (count > 8 ? 3 : count > 3 ? 2 : 1);
  const widths = order.map(([, list]) => colsOf(list.length) * 150 + 90);
  const total = widths.reduce((a, b) => a + b, 0);
  const radius = Math.max(260, total / (2 * Math.PI));

  const tags: MapLayout["tags"] = [];
  const chunkPos = new Map<string, Placed>();
  const primaryTag = new Map<string, string>();

  let cursor = -Math.PI / 2 - (widths[0] ?? 0) / total * Math.PI;
  order.forEach(([tag, list], i) => {
    const share = (widths[i] / total) * Math.PI * 2;
    const angle = cursor + share / 2;
    cursor += share;
    const base = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    const pos = tagOverrides[tag] ?? base;
    tags.push({ tag, count: list.length, pos, angle });

    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    const perp = { x: -dir.y, y: dir.x };
    const cols = colsOf(list.length);
    // Cards are wide and short, so how far apart they must sit depends on the spoke's direction.
    const along = Math.abs(dir.x) * (CHUNK_W + 20) + Math.abs(dir.y) * 92;
    const across = Math.abs(perp.x) * (CHUNK_W + 20) + Math.abs(perp.y) * 92;

    // Oldest nearest the tag, newest at the outer edge: the map grows outward over time.
    const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    sorted.forEach((c, j) => {
      primaryTag.set(c.id, tag);
      if (c.pos_x != null && c.pos_y != null) {
        chunkPos.set(c.id, { x: c.pos_x, y: c.pos_y });
        return;
      }
      const row = Math.floor(j / cols);
      const col = (j % cols) - (cols - 1) / 2;
      const dist = 70 + along * (row + 0.75);
      chunkPos.set(c.id, {
        x: pos.x + dir.x * dist + perp.x * col * across,
        y: pos.y + dir.y * dist + perp.y * col * across,
      });
    });
  });

  return { tags, chunkPos, primaryTag };
}
