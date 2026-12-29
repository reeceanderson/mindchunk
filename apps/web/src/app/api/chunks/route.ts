import { createChunk, listChunks, type Schedule } from "@/lib/chunks";
import { body, fail, json, withUser } from "@/lib/http";

export const GET = withUser(async (user) => json(await listChunks(user.id)));

export const POST = withUser(async (user, req) => {
  const { text, source, due_at, ends_at, all_day, images, parent_id } = await body<{ text: string; source: string; images: unknown[]; parent_id: string } & Schedule>(req);
  const pics = Array.isArray(images) ? images : [];
  if ((!text || !String(text).trim()) && !pics.length) return fail("Nothing to save");
  const src = ["web", "app", "api", "share"].includes(String(source)) ? String(source) : "api";
  const valid = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  const schedule = valid(due_at)
    ? { due_at: new Date(due_at!).toISOString(), ends_at: valid(ends_at) ? new Date(ends_at!).toISOString() : null, all_day: Boolean(all_day) }
    : undefined;
  return json({ chunk: await createChunk(user.id, String(text ?? ""), src, schedule, pics, typeof parent_id === "string" && /^[0-9a-f-]{36}$/i.test(parent_id) ? parent_id : null) }, 201);
});
