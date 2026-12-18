import { query } from "@/lib/db";
import { body, fail, json, withUser } from "@/lib/http";

type Pos = { x: number; y: number };
const valid = (p: unknown): p is Pos =>
  !!p && typeof p === "object" && Number.isFinite((p as Pos).x) && Number.isFinite((p as Pos).y);
const cleanTag = (t: unknown) => String(t ?? "").trim().replace(/^#/, "").toLowerCase().slice(0, 40);

/** Where the user dragged their tag bubbles on the map: { positions: { tag: {x, y} } } */
export const GET = withUser(async (user) => {
  const rows = await query<{ tag: string; x: number; y: number }>(`select tag, x, y from tag_positions where user_id = $1`, [user.id]);
  return json({ positions: Object.fromEntries(rows.map((r) => [r.tag, { x: Number(r.x), y: Number(r.y) }])) });
});

/** Save one bubble: { tag, x, y } */
export const PUT = withUser(async (user, req) => {
  const b = await body<{ tag: string; x: number; y: number }>(req);
  const tag = cleanTag(b.tag);
  if (!tag || !valid(b)) return fail("Which tag, and where?");
  await query(
    `insert into tag_positions (user_id, tag, x, y) values ($1, $2, $3, $4)
     on conflict (user_id, tag) do update set x = excluded.x, y = excluded.y`,
    [user.id, tag, b.x, b.y],
  );
  return json({ ok: true });
});

/**
 * One-time import of positions a browser kept from before they were saved on the
 * server: { positions: { tag: {x, y} } }. Positions already saved are kept.
 */
export const POST = withUser(async (user, req) => {
  const { positions } = await body<{ positions: Record<string, Pos> }>(req);
  if (!positions || typeof positions !== "object") return fail("No positions");
  let added = 0;
  for (const [t, p] of Object.entries(positions).slice(0, 200)) {
    const tag = cleanTag(t);
    if (!tag || !valid(p)) continue;
    const rows = await query(
      `insert into tag_positions (user_id, tag, x, y) values ($1, $2, $3, $4) on conflict (user_id, tag) do nothing returning tag`,
      [user.id, tag, p.x, p.y],
    );
    added += rows.length;
  }
  return json({ added });
});
