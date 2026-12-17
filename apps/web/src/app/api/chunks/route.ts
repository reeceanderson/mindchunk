import { createChunk, listChunks, type Schedule } from "@/lib/chunks";
import { body, fail, json, withUser } from "@/lib/http";

export const GET = withUser(async (user) => json(await listChunks(user.id)));

export const POST = withUser(async (user, req) => {
  const { text, source, due_at, ends_at, all_day } = await body<{ text: string; source: string } & Schedule>(req);
  if (!text || !String(text).trim()) return fail("Nothing to save");
  const src = ["web", "app", "api", "share"].includes(String(source)) ? String(source) : "api";
  const valid = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  const schedule = valid(due_at)
    ? { due_at: new Date(due_at!).toISOString(), ends_at: valid(ends_at) ? new Date(ends_at!).toISOString() : null, all_day: Boolean(all_day) }
    : undefined;
  return json({ chunk: await createChunk(user.id, String(text), src, schedule) }, 201);
});
