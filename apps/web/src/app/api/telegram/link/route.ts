import { createLinkCode, getBotUsername, telegramEnabled } from "@/lib/telegram";
import { fail, json, withUser } from "@/lib/http";

export const POST = withUser(async (user) => {
  if (!telegramEnabled()) return fail("Telegram isn't set up on this server (TELEGRAM_BOT_TOKEN)", 400);
  const bot = await getBotUsername();
  if (!bot) return fail("Couldn't reach Telegram. Check TELEGRAM_BOT_TOKEN.", 502);
  const code = await createLinkCode(user.id);
  return json({ url: `https://t.me/${bot}?start=${code}`, bot, code });
});
