import { removeTag } from "@/lib/chunks";
import { body, fail, json, withUser } from "@/lib/http";

/** Remove a tag from every chunk: { tag } → { removed: count } */
export const DELETE = withUser(async (user, req) => {
  const { tag } = await body<{ tag: string }>(req);
  const t = String(tag ?? "").trim().replace(/^#/, "").toLowerCase();
  if (!t || t.length > 40) return fail("Which tag?");
  return json({ removed: await removeTag(user.id, t) });
});
