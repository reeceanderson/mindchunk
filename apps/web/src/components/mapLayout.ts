import type { Chunk } from "./useChunks";

export const CHUNK_W = 220;
export const INBOX = "inbox";

export type Placed = { x: number; y: number };

export type MapLayout = {
  tags: { tag: string; count: number; pos: Placed; angle: number }[];
  chunkPos: Map<string, Placed>;
  primaryTag: Map<string, string>;
  /** Subtask → the card it hangs from on the map (when that card is on the map too). */
  parentOf: Map<string, string>;
};

export const primaryTagOf = (c: Chunk) => c.tags[0] ?? INBOX;

/** Roughly a map card's height, and the room kept between cards. */
const CHUNK_H = 88;
const GAP = 22;
/** Cards don't sit on the side of a topic that faces the hub, so the line to it stays clear. */
const HUB_GAP = (70 * Math.PI) / 180;
/** Most cards on one ring: the first ring holds up to 8, each ring after it 6 more. */
const ringCapacity = (k: number) => 8 + 6 * k;

type Ring = { rx: number; ry: number; count: number };

/** Where card `j` of a ring's cards sits on its oval, leaving the arc toward the hub open. */
function onRing(ring: Ring, j: number, toHub: number): Placed {
  const span = 2 * Math.PI - HUB_GAP;
  // Evenly spread with half a step of margin at each end: one card sits opposite the hub.
  const a = toHub + HUB_GAP / 2 + (span * (j + 0.5)) / ring.count;
  return { x: Math.cos(a) * ring.rx, y: Math.sin(a) * ring.ry };
}

const apart = (p: Placed, q: Placed) => Math.abs(p.x - q.x) >= CHUNK_W + GAP || Math.abs(p.y - q.y) >= CHUNK_H + GAP;
/** Clear of the topic's own label, which sits at the middle of its rings (about 150 by 40). */
const offLabel = (p: Placed) => Math.abs(p.x) >= CHUNK_W / 2 + 75 + GAP || Math.abs(p.y) >= CHUNK_H / 2 + 20 + GAP;

/** Clear of the hub (a 112px circle at the middle of the map). */
const offHub = (p: Placed) => Math.abs(p.x) >= CHUNK_W / 2 + 56 + GAP || Math.abs(p.y) >= CHUNK_H / 2 + 56 + GAP;

/** Spots around a parent card for its subtasks: nearest first, starting on the side facing away from its topic. */
function* aroundCard(away: number): Generator<Placed> {
  for (let k = 0; k < 40; k++) {
    const rx = CHUNK_W + GAP + k * 50;
    const ry = CHUNK_H + GAP + k * 30;
    const around = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
    const n = Math.max(8, Math.ceil(around / 60));
    for (let i = 0; i < n; i++) {
      const step = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      const a = away + (step * 2 * Math.PI) / n;
      yield { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
    }
  }
}

/**
 * Spare spots around a topic for a card whose ring spot is taken: ovals growing outward,
 * spots spaced closer than a card, the side facing the hub left for last.
 */
function* spareSpots(toHub: number): Generator<Placed> {
  for (let k = 0; k < 60; k++) {
    const rx = CHUNK_W / 2 + 90 + k * 60;
    const ry = CHUNK_H / 2 + 40 + k * 36;
    const around = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
    const n = Math.max(8, Math.ceil(around / 70));
    // Starting opposite the hub and working round both ways, so cards stay on the far side.
    for (let i = 0; i < n; i++) {
      const step = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      const a = toHub + Math.PI + (step * 2 * Math.PI) / n;
      const fromHub = Math.abs(Math.atan2(Math.sin(a - toHub), Math.cos(a - toHub)));
      if (fromHub < HUB_GAP / 2 && k < 30) continue;
      yield { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
    }
  }
}

/**
 * The rings for a topic with `count` cards: each the smallest oval (wider than tall, like
 * the cards) on which its cards don't touch each other, the topic in the middle, or the
 * ring inside it.
 */
function ringsFor(count: number, toHub: number): Ring[] {
  const rings: Ring[] = [];
  const placed: Placed[] = [];
  let left = count;
  // The topic's own label sits in the middle.
  let rx = CHUNK_W / 2 + 90;
  let ry = CHUNK_H / 2 + 40;
  for (let k = 0; left > 0; k++) {
    const n = Math.min(left, ringCapacity(k));
    for (;;) {
      const ring = { rx, ry, count: n };
      const pts = Array.from({ length: n }, (_, j) => onRing(ring, j, toHub));
      const ok = pts.every((p, i) => offLabel(p) && pts.slice(i + 1).every((q) => apart(p, q)) && placed.every((q) => apart(p, q)));
      if (ok) {
        rings.push(ring);
        placed.push(...pts);
        break;
      }
      rx += 12;
      ry += 12 * (CHUNK_H / CHUNK_W) * 1.6;
    }
    left -= n;
    rx += CHUNK_W + GAP;
    ry += CHUNK_H + GAP;
  }
  return rings;
}

/**
 * Radial layout: you in the middle, each tag on a ring around you, and each tag's
 * cards in an oval ring (or a few, for big topics) around it, open on the side facing
 * you. Deterministic, so the map doesn't jump around between refreshes. Anything the
 * user dragged keeps its saved position (cards and topics are both saved on the server),
 * and no card is laid out on top of another card, a topic label or the hub.
 */
export function layoutMap(chunks: Chunk[], tagOverrides: Record<string, Placed>): MapLayout {
  // Subtasks hang from their parent card instead of from a topic.
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const parentOf = new Map<string, string>();
  for (const c of chunks) {
    const p = c.parent_id ? byId.get(c.parent_id) : undefined;
    if (p && p.id !== c.id && !(p.parent_id && byId.has(p.parent_id))) parentOf.set(c.id, p.id);
  }
  const groups = new Map<string, Chunk[]>();
  for (const c of chunks) {
    if (parentOf.has(c.id)) continue;
    const t = primaryTagOf(c);
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t)!.push(c);
  }

  // Biggest clusters first, so they get the prime spots around the hub.
  const order = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

  // Each topic's rings take up room around the hub in proportion to their size. The
  // rings are sized for a topic facing straight out; a rough fit is fine here.
  const outer = order.map(([, list]) => {
    const rings = ringsFor(list.length, Math.PI);
    const last = rings[rings.length - 1];
    return { rx: last.rx + CHUNK_W / 2, ry: last.ry + CHUNK_H / 2 };
  });
  const widths = outer.map((o) => 2 * Math.max(o.rx, o.ry * 1.6) + 60);
  const total = widths.reduce((a, b) => a + b, 0);
  const deepest = Math.max(0, ...outer.map((o) => Math.max(o.rx, o.ry)));
  const radius = Math.max(260, total / (2 * Math.PI), deepest + 120);

  const tags: MapLayout["tags"] = [];
  const chunkPos = new Map<string, Placed>();
  const primaryTag = new Map<string, string>();

  let cursor = -Math.PI / 2 - ((widths[0] ?? 0) / total) * Math.PI;
  order.forEach(([tag, list], i) => {
    const share = (widths[i] / total) * Math.PI * 2;
    const angle = cursor + share / 2;
    cursor += share;
    const base = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    const pos = tagOverrides[tag] ?? base;
    const subs = chunks.filter((c) => list.some((p) => parentOf.get(c.id) === p.id)).length;
    tags.push({ tag, count: list.length + subs, pos, angle });
  });

  // Cards you placed by hand stay put, and everything else keeps clear of them, of
  // every topic label and of the hub, whichever topic they belong to.
  const taken: Placed[] = [];
  for (const c of chunks) {
    if (c.pos_x != null && c.pos_y != null) {
      chunkPos.set(c.id, { x: c.pos_x, y: c.pos_y });
      taken.push({ x: c.pos_x, y: c.pos_y });
    }
  }
  const free = (p: Placed) => offHub(p) && tags.every((t) => offLabel({ x: p.x - t.pos.x, y: p.y - t.pos.y })) && taken.every((q) => apart(p, q));

  order.forEach(([tag, list], i) => {
    const pos = tags[i].pos;
    // The open side of the ring faces the hub, wherever the topic has been moved to.
    const toHub = Math.atan2(-pos.y, -pos.x);
    const rings = ringsFor(list.length, toHub);

    // Oldest first, on the innermost ring: the map grows outward over time.
    const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    let j = 0;
    for (const ring of rings) {
      for (let r = 0; r < ring.count; r++, j++) {
        const c = sorted[j];
        primaryTag.set(c.id, tag);
        if (chunkPos.has(c.id)) continue;
        // Its spot on the ring, unless something already sits there: then the nearest free spot.
        const ideal = onRing(ring, r, toHub);
        let p = { x: pos.x + ideal.x, y: pos.y + ideal.y };
        if (!free(p)) {
          for (const s of spareSpots(toHub)) {
            const q = { x: pos.x + s.x, y: pos.y + s.y };
            if (free(q)) {
              p = q;
              break;
            }
          }
        }
        chunkPos.set(c.id, p);
        taken.push(p);
      }
    }
  });

  // Subtasks: around their parent, oldest nearest, clear of everything placed so far.
  const subs = chunks.filter((c) => parentOf.has(c.id)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const c of subs) {
    const parentId = parentOf.get(c.id)!;
    const tag = primaryTag.get(parentId) ?? INBOX;
    primaryTag.set(c.id, tag);
    if (chunkPos.has(c.id)) continue;
    const at = chunkPos.get(parentId)!;
    const topic = tags.find((t) => t.tag === tag)?.pos ?? { x: 0, y: 0 };
    const away = Math.atan2(at.y - topic.y, at.x - topic.x);
    let p = { x: at.x + Math.cos(away) * (CHUNK_W + GAP), y: at.y };
    for (const s of aroundCard(away)) {
      const q = { x: at.x + s.x, y: at.y + s.y };
      if (free(q)) {
        p = q;
        break;
      }
    }
    chunkPos.set(c.id, p);
    taken.push(p);
  }

  return { tags, chunkPos, primaryTag, parentOf };
}
