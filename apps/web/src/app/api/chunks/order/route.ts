import { setOrder } from "@/lib/chunks";
import { body, fail, json, withUser } from "@/lib/http";

/** PUT { ids: [...] }: the order you dragged a group's cards into. */
export const PUT = withUser(async (user, req) => {
  const { ids } = await body<{ ids: unknown }>(req);
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((i) => typeof i === "string" && /^[0-9a-f-]{36}$/i.test(i))) return fail("Bad order");
  await setOrder(user.id, ids as string[]);
  return json({ ok: true });
});
