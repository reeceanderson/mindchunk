import { deleteChunk, getChunk, processChunk, updateChunk, type ChunkPatch } from "@/lib/chunks";
import { KINDS } from "@/lib/ai";
import { isRepeat } from "@/lib/repeat";
import { body, fail, json, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

export const GET = withUser(async (user, _req, { params }: Ctx) => {
  const { id } = await params;
  if (!UUID.test(id)) return fail("Not found", 404);
  const chunk = await getChunk(user.id, id);
  return chunk ? json({ chunk }) : fail("Not found", 404);
});

export const PATCH = withUser(async (user, req, { params }: Ctx) => {
  const { id } = await params;
  if (!UUID.test(id)) return fail("Not found", 404);
  const b = await body<ChunkPatch & { resort: boolean }>(req);

  if (b.resort) {
    if (b.raw !== undefined) await updateChunk(user.id, id, { raw: b.raw });
    const chunk = await processChunk(user.id, id);
    return chunk ? json({ chunk }) : fail("Not found", 404);
  }

  const patch: ChunkPatch = {};
  if (typeof b.title === "string") patch.title = b.title;
  if (b.description === null || typeof b.description === "string") patch.description = b.description === null ? null : b.description.trim();
  if (Array.isArray(b.images)) patch.images = b.images.map(String);
  if (b.parent_id === null || (typeof b.parent_id === "string" && UUID.test(b.parent_id))) patch.parent_id = b.parent_id;
  if (b.url === null || b.url === "") patch.url = null;
  else if (typeof b.url === "string") {
    let u = b.url.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u}`;
    try {
      const parsed = new URL(u);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return fail("Links must start with http:// or https://");
      patch.url = parsed.toString().slice(0, 2000);
    } catch {
      return fail("That doesn't look like a link");
    }
  }
  if (typeof b.raw === "string") patch.raw = b.raw;
  if (typeof b.kind === "string" && (KINDS as readonly string[]).includes(b.kind)) patch.kind = b.kind;
  if (Array.isArray(b.tags)) patch.tags = b.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean);
  if (Array.isArray(b.items)) patch.items = b.items.map((i) => ({ text: String(i?.text ?? ""), done: Boolean(i?.done) }));
  if (typeof b.done === "boolean") patch.done = b.done;
  if (b.due_at === null || (typeof b.due_at === "string" && !Number.isNaN(Date.parse(b.due_at)))) {
    patch.due_at = b.due_at ? new Date(b.due_at).toISOString() : null;
  }
  if (b.ends_at === null || (typeof b.ends_at === "string" && !Number.isNaN(Date.parse(b.ends_at)))) {
    patch.ends_at = b.ends_at ? new Date(b.ends_at).toISOString() : null;
  }
  if (typeof b.all_day === "boolean") patch.all_day = b.all_day;
  if (b.repeat === null || isRepeat(b.repeat)) patch.repeat = b.repeat;
  if (b.pos_x === null || Number.isFinite(b.pos_x)) patch.pos_x = b.pos_x ?? null;
  if (b.pos_y === null || Number.isFinite(b.pos_y)) patch.pos_y = b.pos_y ?? null;

  const chunk = await updateChunk(user.id, id, patch);
  return chunk ? json({ chunk }) : fail("Not found", 404);
});

export const DELETE = withUser(async (user, _req, { params }: Ctx) => {
  const { id } = await params;
  if (!UUID.test(id)) return fail("Not found", 404);
  await deleteChunk(user.id, id);
  return json({ ok: true });
});
