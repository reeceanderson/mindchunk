import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { query, queryOne } from "./db";

/** Pictures live on disk next to the database (in Docker: the ./data volume). The ignore
 * comments keep the bundler from trying to trace these runtime paths into the build. */
const DIR = process.env.UPLOAD_DIR ?? path.join(/*turbopackIgnore: true*/ path.dirname(process.env.PGLITE_DIR ?? "./data/pglite"), "uploads");

export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGES = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isFileId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const fileUrl = (id: string) => `/api/files/${id}`;

/**
 * What the bytes really are. Only raster formats every browser shows; never SVG,
 * which can carry script. The type the browser claimed is ignored.
 */
export function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const at = (o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && at(1, "PNG")) return { mime: "image/png", ext: "png" };
  if (at(0, "GIF8")) return { mime: "image/gif", ext: "gif" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { mime: "image/webp", ext: "webp" };
  if (at(4, "ftypavif") || at(4, "ftypavis")) return { mime: "image/avif", ext: "avif" };
  return null;
}

const fileOnDisk = (id: string, ext: string) => path.join(/*turbopackIgnore: true*/ DIR, `${id}.${ext}`);

/** Stores a picture for a user. Returns null when the bytes aren't a supported image. */
export async function saveFile(
  userId: string,
  bytes: Uint8Array,
  opts: { role?: "image" | "link"; chunkId?: string } = {},
): Promise<string | null> {
  if (!bytes.length || bytes.length > MAX_BYTES) return null;
  const type = sniff(bytes);
  if (!type) return null;
  const row = await queryOne<{ id: string }>(
    `insert into files (user_id, chunk_id, role, mime, ext, bytes) values ($1, $2, $3, $4, $5, $6) returning id`,
    [userId, opts.chunkId ?? null, opts.role ?? "image", type.mime, type.ext, bytes.length],
  );
  try {
    await mkdir(/*turbopackIgnore: true*/ DIR, { recursive: true });
    await writeFile(/*turbopackIgnore: true*/ fileOnDisk(row!.id, type.ext), bytes);
  } catch (err) {
    await query(`delete from files where id = $1`, [row!.id]);
    throw err;
  }
  return row!.id;
}

/** A user's own picture, or null. */
export async function loadFile(userId: string, id: string): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!isFileId(id)) return null;
  const row = await queryOne<{ mime: string; ext: string }>(`select mime, ext from files where id = $1 and user_id = $2`, [id, userId]);
  if (!row) return null;
  try {
    return { bytes: await readFile(/*turbopackIgnore: true*/ fileOnDisk(id, row.ext)), mime: row.mime };
  } catch {
    return null;
  }
}

/**
 * Makes `ids` (in this order) the capture's pictures: keeps the ones the user owns and
 * that aren't on another capture, and lets go of pictures that were taken off.
 */
export async function setChunkImages(userId: string, chunkId: string, ids: unknown[]): Promise<string[]> {
  const wanted = [...new Set(ids.filter(isFileId).map((s) => s.toLowerCase()))].slice(0, MAX_IMAGES);
  const ok = wanted.length
    ? await query<{ id: string }>(
        `update files set chunk_id = $2 where user_id = $1 and role = 'image' and id = any($3::uuid[])
           and (chunk_id is null or chunk_id = $2) returning id`,
        [userId, chunkId, wanted],
      )
    : [];
  const okIds = new Set(ok.map((r) => String(r.id)));
  const kept = wanted.filter((id) => okIds.has(id));
  await query(
    `update files set chunk_id = null where chunk_id = $1 and role = 'image' and not (id = any($2::uuid[]))`,
    [chunkId, kept],
  );
  await query(`update chunks set images = $3 where user_id = $1 and id = $2`, [userId, chunkId, kept]);
  return kept;
}

/** Lets go of a capture's saved link preview (when its link changes). */
export async function dropLinkImages(chunkId: string) {
  await query(`update files set chunk_id = null where chunk_id = $1 and role = 'link'`, [chunkId]);
}

/** Deletes pictures that belong to no capture, a day after they were uploaded. */
export async function purgeFiles(): Promise<number> {
  const rows = await query<{ id: string; ext: string }>(
    `delete from files where chunk_id is null and created_at < now() - interval '1 day' returning id, ext`,
  );
  for (const r of rows) await unlink(/*turbopackIgnore: true*/ fileOnDisk(String(r.id), r.ext)).catch(() => {});
  return rows.length;
}
