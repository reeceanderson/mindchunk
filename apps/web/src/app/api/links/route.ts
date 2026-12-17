import { linkChunks } from "@/lib/chunks";
import { body, fail, json, withUser } from "@/lib/http";

const UUID = /^[0-9a-f-]{36}$/i;

/** Connect or disconnect two chunks by hand: { a, b, connected } */
export const POST = withUser(async (user, req) => {
  const { a, b, connected } = await body<{ a: string; b: string; connected: boolean }>(req);
  if (!UUID.test(String(a)) || !UUID.test(String(b)) || a === b) return fail("Pick two different chunks");
  await linkChunks(user.id, String(a), String(b), connected !== false);
  return json({ ok: true });
});
