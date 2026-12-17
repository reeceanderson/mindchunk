import { query } from "@/lib/db";
import { body, fail, json, withUser } from "@/lib/http";

export const POST = withUser(async (user, req) => {
  const { token } = await body<{ token: string }>(req);
  if (!token || !/^Expo(nent)?PushToken\[.+\]$/.test(String(token))) return fail("Not an Expo push token");
  await query(
    `insert into push_tokens (token, user_id) values ($1, $2) on conflict (token) do update set user_id = excluded.user_id`,
    [token, user.id],
  );
  return json({ ok: true });
});
