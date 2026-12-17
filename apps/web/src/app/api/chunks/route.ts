import { createChunk, listChunks } from "@/lib/chunks";
import { body, fail, json, withUser } from "@/lib/http";

export const GET = withUser(async (user) => json(await listChunks(user.id)));

export const POST = withUser(async (user, req) => {
  const { text, source } = await body<{ text: string; source: string }>(req);
  if (!text || !String(text).trim()) return fail("Nothing to save");
  const src = ["web", "app", "api", "share"].includes(String(source)) ? String(source) : "api";
  return json({ chunk: await createChunk(user.id, String(text), src) }, 201);
});
