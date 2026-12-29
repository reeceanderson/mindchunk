import "server-only";
import { query, queryOne } from "./db";
import { describeCapture, ownWords, sortCapture } from "./ai";
import { firstUrl, unfurl } from "./unfurl";
import { dropLinkImages, setChunkImages } from "./files";
import { isRepeat, nextOccurrence, type Repeat } from "./repeat";

export type Chunk = {
  id: string;
  raw: string;
  title: string | null;
  summary: string | null;
  description: string | null;
  kind: string;
  tags: string[];
  items: { text: string; done: boolean }[];
  due_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  repeat: Repeat | null;
  /** When the series started: occurrences are counted from it, so the 31st stays the 31st. */
  repeat_from: string | null;
  remind_status: string | null;
  sorted_by: string | null;
  url: string | null;
  link_title: string | null;
  link_image: string | null;
  /** Uploaded pictures (file ids, shown at /api/files/:id), in order. */
  images: string[];
  /** The card this one is a subtask of. */
  parent_id: string | null;
  /** Where you dragged it in the feed: lower comes first. Null until you reorder its group. */
  rank: number | null;
  source: string;
  status: "processing" | "ready" | "failed";
  done: boolean;
  pos_x: number | null;
  pos_y: number | null;
  created_at: string;
  updated_at: string;
  /** When it was marked done; it is deleted 7 days later. */
  done_at: string | null;
};

/** Saves the order you dragged cards into: the first id gets the lowest rank. */
export async function setOrder(userId: string, ids: string[]) {
  for (let i = 0; i < ids.length; i++) {
    await query(`update chunks set rank = $3 where user_id = $1 and id = $2`, [userId, ids[i], i]);
  }
}

export type ChunkLink = { a: string; b: string; reason: string | null; created_by: string };

const COLS = `id, raw, title, summary, description, kind, tags, items, due_at, ends_at, all_day, repeat, repeat_from, remind_status, sorted_by, url, link_title, link_image, images, parent_id, rank,
  source, status, done, done_at, pos_x, pos_y, created_at, updated_at`;

function normalize(row: Record<string, unknown>): Chunk {
  const r = row as Chunk & { items: unknown; due_at: unknown; created_at: unknown; updated_at: unknown };
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));
  return {
    ...r,
    items: typeof r.items === "string" ? JSON.parse(r.items) : ((r.items as Chunk["items"]) ?? []),
    tags: r.tags ?? [],
    images: (r.images ?? []).map(String),
    due_at: iso(r.due_at),
    ends_at: iso(r.ends_at),
    repeat_from: iso(r.repeat_from),
    done_at: iso(r.done_at),
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at)!,
  };
}

export async function listChunks(userId: string): Promise<{ chunks: Chunk[]; links: ChunkLink[] }> {
  const rows = await query(`select ${COLS} from chunks where user_id = $1 order by created_at desc limit 2000`, [userId]);
  const links = await query<ChunkLink>(`select a, b, reason, created_by from chunk_links where user_id = $1`, [userId]);
  return { chunks: rows.map(normalize), links };
}

export async function getChunk(userId: string, id: string): Promise<Chunk | null> {
  const row = await queryOne(`select ${COLS} from chunks where user_id = $1 and id = $2`, [userId, id]);
  return row ? normalize(row) : null;
}

export type Schedule = { due_at: string; ends_at?: string | null; all_day?: boolean };

/**
 * Saves the raw capture immediately, then sorts it in the background.
 * `schedule` comes from the calendar (a capture dropped on a day or time slot);
 * a time written in the text itself still wins over it.
 */
export async function createChunk(
  userId: string,
  raw: string,
  source: string,
  schedule?: Schedule,
  images: unknown[] = [],
  parentId?: string | null,
): Promise<Chunk> {
  const text = raw.trim().slice(0, 10_000);
  const row = await queryOne(
    `insert into chunks (user_id, raw, source, url, due_at, ends_at, all_day, remind_status)
     values ($1, $2, $3, $4, $5, $6, $7, case when $5::timestamptz > now() then 'pending' end) returning ${COLS}`,
    [userId, text, source, firstUrl(text), schedule?.due_at ?? null, schedule?.ends_at ?? null, schedule?.all_day ?? false],
  );
  let chunk = normalize(row!);
  if (images.length) {
    chunk = { ...chunk, images: await setChunkImages(userId, chunk.id, images) };
  }
  if (parentId) chunk = { ...chunk, parent_id: await setParent(userId, chunk.id, parentId) };
  void processChunk(userId, chunk.id).catch((err) => console.error("[mindchunk] process failed", err));
  return chunk;
}

/** Tags the rule-based sorter uses when it can't tell the topic. */
export const FILLER_TAGS = ["inbox", "notes", "reminders", "events", "tasks", "lists", "links", "ideas"];

const inFlight = new Map<string, Promise<Chunk | null>>();

/** Runs AI sorting + link unfurling for one chunk. Safe to call twice; concurrent calls share work. */
export function processChunk(userId: string, id: string): Promise<Chunk | null> {
  const existing = inFlight.get(id);
  if (existing) return existing;
  const job = runProcess(userId, id).finally(() => inFlight.delete(id));
  inFlight.set(id, job);
  return job;
}

async function runProcess(userId: string, id: string): Promise<Chunk | null> {
  const chunk = await getChunk(userId, id);
  if (!chunk) return null;

  if (!chunk.raw.trim()) {
    // Just pictures: nothing for the AI to read.
    const n = chunk.images.length;
    await query(
      `update chunks set title = coalesce(title, $3), kind = 'note', status = 'ready', sorted_by = 'user', sorted_at = now(), updated_at = now()
        where user_id = $1 and id = $2`,
      [userId, id, n > 1 ? `${n} photos` : "Photo"],
    );
    return getChunk(userId, id);
  }

  try {
    const user = await queryOne<{ timezone: string }>(`select timezone from users where id = $1`, [userId]);
    const tagRows = await query<{ tag: string }>(
      `select tag from (select unnest(tags) as tag from chunks where user_id = $1 and id <> $2) t
        group by tag order by count(*) desc limit 40`,
      [userId, id],
    );
    const recent = await query<{ id: string; title: string }>(
      `select id, coalesce(title, left(raw, 60)) as title from chunks
        where user_id = $1 and id <> $2 and status = 'ready' order by created_at desc limit 40`,
      [userId, id],
    );

    const [sorted, link] = await Promise.all([
      sortCapture({
        text: chunk.raw,
        timeZone: user?.timezone ?? "UTC",
        // The rules' catch-all tags would only teach the model to file things under "inbox".
        existingTags: tagRows.map((t) => t.tag).filter((t) => !FILLER_TAGS.includes(t)),
        recent,
      }),
      // The preview is fetched once per link; re-sorting reuses it.
      chunk.url && !chunk.link_title && !chunk.link_image
        ? unfurl(chunk.url, { userId, chunkId: id })
        : Promise.resolve({ title: chunk.link_title, image: chunk.link_image }),
    ]);

    // A time found in the text replaces the schedule; with none, an existing one
    // (from the calendar, or set by hand) stays. Only a future time arms a reminder,
    // so re-sorting an old chunk never re-sends its reminder. A calendar block with
    // an end time reads as an event.
    const found = Boolean(sorted.dueAt);
    await query(
      `update chunks set title = $3, summary = $4,
         kind = case
           when $13 or due_at is null then $5
           when ends_at is not null and $5 in ('note', 'task') then 'event'
           when $5 = 'note' then 'task'
           else $5 end,
         -- A leading #tag files it there; otherwise its tags (groups you made) stay as they are.
         tags = case when cardinality($6::text[]) > 0 then array_prepend(($6::text[])[1], array_remove(tags, ($6::text[])[1])) else tags end,
         items = $7::jsonb,
         due_at = case when $13 then $8 else due_at end,
         ends_at = case when $13 then $9 else ends_at end,
         all_day = case when $13 then $10 else all_day end,
         remind_status = case
           when (case when $13 then $8 else due_at end) is null then null
           when (case when $13 then $8 else due_at end) > now() then 'pending'
           else coalesce(remind_status, 'sent') end,
         link_title = coalesce($11, link_title), link_image = coalesce($12, link_image), status = 'ready', updated_at = now(),
         sorted_by = $14, sorted_at = now(),
         sort_attempts = case when $14 = 'llm' then 0 else sort_attempts + 1 end,
         description = coalesce($15, description),
         repeat = case when $13 then $16 else repeat end,
         repeat_from = case when $13 then $8 else repeat_from end
       where user_id = $1 and id = $2`,
      [
        userId,
        id,
        // The page's title names a bare link; anything you wrote yourself names it instead.
        sorted.kind === "link" && link.title && !ownWords(chunk.raw) ? link.title.slice(0, 80) : sorted.title,
        sorted.summary,
        sorted.kind,
        sorted.tags,
        JSON.stringify(sorted.items),
        sorted.dueAt,
        sorted.endsAt,
        sorted.allDay,
        link.title,
        link.image,
        found,
        sorted.by,
        sorted.description,
        sorted.repeat,
      ],
    );
    await rollRepeats(id);
    // Filed under a card the capture names (or that the AI is sure of), unless you already chose one.
    if (sorted.parent && !chunk.parent_id) await setParent(userId, id, sorted.parent);
    if (sorted.by === "llm") {
      // The AI answers again: let rule-sorted captures retry now rather than after their backoff.
      await query(`update chunks set sort_attempts = 0, sorted_at = null where user_id = $1 and sorted_by = 'rules' and sort_attempts > 0`, [userId]);
    }
    for (const r of sorted.related) {
      const [a, b] = [id, r.id].sort();
      await query(
        `insert into chunk_links (user_id, a, b, reason, created_by) values ($1, $2, $3, $4, 'ai') on conflict do nothing`,
        [userId, a, b, r.reason || null],
      );
    }
  } catch (err) {
    console.error("[mindchunk] sorting failed", err);
    await query(
      `update chunks set status = 'failed', title = coalesce(title, left(raw, 60)), updated_at = now(),
         sorted_at = now(), sort_attempts = sort_attempts + 1 where id = $1`,
      [id],
    );
  }
  return getChunk(userId, id);
}

export type ChunkPatch = Partial<{
  title: string;
  description: string | null;
  images: string[];
  /** A link set by hand (null removes it). */
  url: string | null;
  /** Makes it a subtask of another card (null takes it out). */
  parent_id: string | null;
  raw: string;
  kind: string;
  tags: string[];
  items: { text: string; done: boolean }[];
  due_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  repeat: Repeat | null;
  done: boolean;
  pos_x: number | null;
  pos_y: number | null;
}>;

export async function updateChunk(userId: string, id: string, patch: ChunkPatch): Promise<Chunk | null> {
  const sets: string[] = [];
  const params: unknown[] = [userId, id];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    sets.push(sql.replace("?", `$${params.length}`));
  };
  // A hand edit to what sorting decides means it's settled: don't re-sort it automatically.
  if ([patch.title, patch.description, patch.kind, patch.tags, patch.items].some((v) => v !== undefined)) sets.push("sorted_by = 'user'");
  if (patch.title !== undefined) add("title = ?", patch.title.slice(0, 120));
  // "" means you cleared it on purpose: the AI won't write a new one.
  if (patch.description !== undefined) add("description = ?", patch.description === null ? null : patch.description.slice(0, 600));
  if (patch.images !== undefined) await setChunkImages(userId, id, patch.images);
  let newLink: string | null | undefined;
  if (patch.raw !== undefined) {
    const raw = patch.raw.slice(0, 10_000);
    // The description explains what was sent: new text needs a new one, written when next opened,
    // unless you wrote or edited what the card shows yourself.
    params.push(raw);
    if (patch.description === undefined) sets.push(`description = case when raw = $${params.length} or sorted_by = 'user' then description else null end`);
    add("raw = ?", raw);
    // A different link in the text gets a new preview. Only a change to the link in the
    // text counts, so editing the words keeps a link you added by hand.
    const before = await getChunk(userId, id);
    const url = firstUrl(raw);
    if (patch.url === undefined && before && firstUrl(before.raw) !== url && before.url !== url) {
      newLink = url;
      add("url = ?", url);
      sets.push("link_title = null", "link_image = null");
      await dropLinkImages(id);
    }
  }
  if (patch.kind !== undefined) add("kind = ?", patch.kind);
  if (patch.tags !== undefined) add("tags = ?", patch.tags.slice(0, 8));
  if (patch.items !== undefined) add("items = ?::jsonb", JSON.stringify(patch.items.slice(0, 100)));
  if (patch.done === true) {
    // Ticking off a repeating capture moves it on to its next time instead.
    const c = await getChunk(userId, id);
    if (c?.repeat && c.due_at) {
      await advance(c, new Date(Math.max(Date.now(), Date.parse(c.due_at))), await zoneOf(userId));
      delete patch.done;
    }
  }
  if (patch.done !== undefined) {
    add("done = ?", patch.done);
    sets.push(`done_at = case when $${params.length} then coalesce(done_at, now()) else null end`);
  }
  if (patch.pos_x !== undefined) add("pos_x = ?", patch.pos_x);
  if (patch.pos_y !== undefined) add("pos_y = ?", patch.pos_y);
  if (patch.ends_at !== undefined) add("ends_at = ?", patch.ends_at);
  if (patch.all_day !== undefined) add("all_day = ?", patch.all_day);
  let dueParam: string | null = null;
  if (patch.due_at !== undefined) {
    add("due_at = ?", patch.due_at);
    dueParam = `$${params.length}::timestamptz`;
    // A new or moved time re-arms the reminder, but only if it's still ahead.
    params.push(patch.due_at);
    const p = `$${params.length}`;
    sets.push(`remind_status = case when ${p}::timestamptz is null then null when ${p}::timestamptz > now() then 'pending' else 'sent' end`);
    if (patch.ends_at === undefined) {
      // Moving an event keeps its length.
      sets.push(`ends_at = case when ends_at is null or due_at is null or ${p}::timestamptz is null then null else ${p}::timestamptz + (ends_at - due_at) end`);
    }
  }
  if (patch.repeat !== undefined) add("repeat = ?", patch.repeat);
  // A series counts from its latest hand-set start.
  if (patch.due_at !== undefined || patch.repeat !== undefined) sets.push(`repeat_from = ${dueParam ?? "due_at"}`);
  if (patch.parent_id !== undefined) await setParent(userId, id, patch.parent_id);
  if (patch.url !== undefined) {
    const before = await getChunk(userId, id);
    if (before && before.url !== patch.url) {
      newLink = patch.url;
      add("url = ?", patch.url);
      sets.push("link_title = null", "link_image = null");
      await dropLinkImages(id);
    }
  }
  if (!sets.length) return getChunk(userId, id);
  await query(`update chunks set ${sets.join(", ")}, updated_at = now() where user_id = $1 and id = $2`, params);
  await rollRepeats(id);
  if (newLink) void refreshLink(userId, id, newLink);
  return getChunk(userId, id);
}

/**
 * Puts a card under another one, or (with null) takes it out. Subtasks are one level
 * deep: under a subtask means under that subtask's parent, and a card's own subtasks
 * move along with it. Returns the parent it ended up with.
 */
export async function setParent(userId: string, id: string, parentId: string | null): Promise<string | null> {
  if (!parentId) {
    await query(`update chunks set parent_id = null, updated_at = now() where user_id = $1 and id = $2`, [userId, id]);
    return null;
  }
  const target = await queryOne<{ id: string; parent_id: string | null }>(
    `select id, parent_id from chunks where user_id = $1 and id = $2`,
    [userId, parentId],
  );
  const parent = target ? String(target.parent_id ?? target.id) : null;
  if (!parent || parent === id) return (await getChunk(userId, id))?.parent_id ?? null;
  await query(`update chunks set parent_id = $3, updated_at = now() where user_id = $1 and (id = $2 or parent_id = $2)`, [userId, id, parent]);
  return parent;
}

/** Fetches a link preview in the background and saves it, unless the link changed again meanwhile. */
async function refreshLink(userId: string, id: string, url: string) {
  const link = await unfurl(url, { userId, chunkId: id });
  if (!link.title && !link.image) return;
  await query(
    `update chunks set link_title = $4, link_image = $5, updated_at = now() where user_id = $1 and id = $2 and url = $3`,
    [userId, id, url, link.title, link.image],
  );
}

const zoneOf = async (userId: string) =>
  (await queryOne<{ timezone: string }>(`select timezone from users where id = $1`, [userId]))?.timezone ?? "UTC";

/** Moves a repeating capture to its first time after `after`, keeping its length, and re-arms the reminder. */
async function advance(c: Pick<Chunk, "id" | "repeat" | "repeat_from" | "due_at">, after: Date, timeZone: string) {
  if (!c.repeat || !c.due_at) return;
  const next = nextOccurrence(new Date(c.repeat_from ?? c.due_at), c.repeat, after, timeZone);
  await query(
    `update chunks set due_at = $2, ends_at = ends_at + ($2::timestamptz - due_at), remind_status = 'pending', done = false, done_at = null, updated_at = now()
      where id = $1`,
    [c.id, next.toISOString()],
  );
}

/** Removes captures that have been done (in the archive) for more than 7 days. */
export async function purgeArchive(): Promise<number> {
  const rows = await query<{ id: string }>(`DELETE FROM chunks WHERE done AND done_at < now() - interval '7 days' RETURNING id`);
  return rows.length;
}

/**
 * Repeating captures whose time has passed (their reminder went out, or the time was
 * set in the past) move on to their next time. Pass an id to check just that one.
 */
export async function rollRepeats(id?: string) {
  const rows = await query<{ id: string; repeat: Repeat; repeat_from: unknown; due_at: unknown; timezone: string }>(
    `select c.id, c.repeat, c.repeat_from, c.due_at, u.timezone from chunks c join users u on u.id = c.user_id
      where c.repeat is not null and c.due_at <= now() and c.remind_status is distinct from 'pending'
        and c.remind_status is distinct from 'sending' ${id ? "and c.id = $1" : ""} limit 200`,
    id ? [id] : [],
  );
  const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
  for (const r of rows) {
    if (!isRepeat(r.repeat)) continue;
    await advance({ id: r.id, repeat: r.repeat, repeat_from: iso(r.repeat_from), due_at: iso(r.due_at) }, new Date(), r.timezone || "UTC");
  }
}

export async function deleteChunk(userId: string, id: string) {
  await query(`delete from chunks where user_id = $1 and id = $2`, [userId, id]);
}

export async function linkChunks(userId: string, x: string, y: string, add: boolean) {
  const [a, b] = [x, y].sort();
  if (add) {
    await query(
      `insert into chunk_links (user_id, a, b, created_by)
       select $1, $2, $3, 'user' where exists (select 1 from chunks where user_id = $1 and id = $2)
         and exists (select 1 from chunks where user_id = $1 and id = $3)
       on conflict (a, b) do update set created_by = 'user'`,
      [userId, a, b],
    );
  } else {
    await query(`delete from chunk_links where user_id = $1 and a = $2 and b = $3`, [userId, a, b]);
  }
}

/**
 * Re-sorts captures the AI couldn't handle (sorted by the rules, or failed) once it
 * answers again. Each one waits longer between tries (1, 2, 4… minutes, at most
 * 8 tries); a capture edited by hand is left alone.
 */
export async function retagWithAi(limit = 3) {
  const rows = await query<{ id: string; user_id: string }>(
    `select id, user_id from chunks
      where (status = 'failed' or (status = 'ready' and sorted_by = 'rules'))
        and sort_attempts < 8
        and (sorted_at is null or sorted_at < now() - interval '1 minute' * power(2, sort_attempts))
      order by created_at desc limit ${Math.max(1, Math.floor(limit))}`,
  );
  for (const r of rows) await processChunk(r.user_id, r.id);
}

/**
 * Takes a tag off every chunk that has it; returns how many changed. That counts as
 * a hand edit (so automatic re-sorting won't put it back), except for the rules'
 * catch-all tags, whose chunks should still get proper tags from the AI later.
 */
export async function removeTag(userId: string, tag: string): Promise<number> {
  const rows = await query<{ id: string }>(
    `update chunks set tags = array_remove(tags, $2),
       sorted_by = case when $3 then sorted_by else 'user' end, updated_at = now()
     where user_id = $1 and $2 = any(tags) returning id`,
    [userId, tag, FILLER_TAGS.includes(tag)],
  );
  return rows.length;
}

/** Asks the AI for the description of a capture and stores it. */
export async function describeChunk(userId: string, id: string): Promise<Chunk | null> {
  const c = await getChunk(userId, id);
  if (!c) return null;
  const description = await describeCapture({ text: c.raw, title: c.title, kind: c.kind });
  await query(`update chunks set description = $3 where user_id = $1 and id = $2 and description is null`, [userId, id, description]);
  return { ...c, description };
}
