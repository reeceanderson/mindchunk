import { query } from "@/lib/db";
import { isValidTimeZone } from "@/lib/dates";
import { body, fail, json, withUser } from "@/lib/http";
import { llmConfigured } from "@/lib/ai";
import { getBotUsername, telegramEnabled } from "@/lib/telegram";

export const GET = withUser(async (user) =>
  json({
    user,
    features: { ai: llmConfigured(), telegram: telegramEnabled(), telegramBot: await getBotUsername() },
  }),
);

export const PATCH = withUser(async (user, req) => {
  const { name, timezone, disconnectTelegram } = await body<{ name: string; timezone: string; disconnectTelegram: boolean }>(req);
  if (timezone !== undefined) {
    if (!isValidTimeZone(String(timezone))) return fail("Unknown time zone");
    await query(`update users set timezone = $2 where id = $1`, [user.id, timezone]);
  }
  if (name !== undefined) await query(`update users set name = $2 where id = $1`, [user.id, String(name).slice(0, 80)]);
  if (disconnectTelegram) await query(`update users set telegram_chat_id = null where id = $1`, [user.id]);
  return json({ ok: true });
});
