import "server-only";
import { randomBytes } from "node:crypto";
import { query, queryOne } from "./db";
import { createChunk, processChunk } from "./chunks";

/**
 * Telegram capture bot.
 *
 *   TELEGRAM_BOT_TOKEN       from @BotFather (required)
 *   TELEGRAM_MODE            "polling" (default; works behind NAT on a home server)
 *                            or "webhook" (needs a public HTTPS URL)
 *   TELEGRAM_WEBHOOK_SECRET  required in webhook mode; Telegram echoes it in a header
 */

const API = "https://api.telegram.org";

export function telegramEnabled() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

async function tg<T = unknown>(method: string, body: Record<string, unknown>, timeoutMs = 15_000): Promise<T> {
  const res = await fetch(`${API}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`telegram ${method}: ${data.description}`);
  return data.result;
}

export function sendTelegram(chatId: string, text: string) {
  return tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true });
}

let botUsername: string | null = null;
export async function getBotUsername(): Promise<string | null> {
  if (!telegramEnabled()) return null;
  if (botUsername) return botUsername;
  try {
    botUsername = (await tg<{ username: string }>("getMe", {})).username;
  } catch {
    return null;
  }
  return botUsername;
}

/** A short-lived code the user sends to the bot as "/start CODE" to connect their account. */
export async function createLinkCode(userId: string): Promise<string> {
  const code = randomBytes(6).toString("base64url");
  await query(`delete from telegram_link_codes where user_id = $1 or expires_at < now()`, [userId]);
  await query(
    `insert into telegram_link_codes (code, user_id, expires_at) values ($1, $2, now() + interval '15 minutes')`,
    [code, userId],
  );
  return code;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const KIND_LABEL: Record<string, string> = {
  note: "📝 Note",
  reminder: "⏰ Reminder",
  event: "📅 Event",
  task: "✅ Task",
  list: "📋 List",
  link: "🔗 Link",
  idea: "💡 Idea",
};

type Update = {
  update_id: number;
  message?: { chat: { id: number }; text?: string; caption?: string; voice?: unknown; photo?: unknown };
};

export async function handleUpdate(update: Update) {
  const msg = update.message;
  if (!msg) return;
  const chatId = String(msg.chat.id);
  const text = (msg.text ?? msg.caption ?? "").trim();

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1];
    if (!code) {
      await sendTelegram(chatId, "Hi! Open Mindchunk → Settings → Connect Telegram to link this chat.");
      return;
    }
    const row = await queryOne<{ user_id: string }>(
      `delete from telegram_link_codes where code = $1 and expires_at > now() returning user_id`,
      [code],
    );
    if (!row) {
      await sendTelegram(chatId, "That link has expired. Make a new one in Settings.");
      return;
    }
    await query(`update users set telegram_chat_id = null where telegram_chat_id = $1`, [chatId]);
    await query(`update users set telegram_chat_id = $1 where id = $2`, [chatId, row.user_id]);
    await sendTelegram(chatId, "Connected ✨ Send me anything you want to remember, or a reminder like “call mum tomorrow at 6pm”.");
    return;
  }

  const user = await queryOne<{ id: string; timezone: string }>(
    `select id, timezone from users where telegram_chat_id = $1`,
    [chatId],
  );
  if (!user) {
    await sendTelegram(chatId, "This chat isn't connected yet. Open Mindchunk → Settings → Connect Telegram.");
    return;
  }
  if (!text) {
    await sendTelegram(chatId, "I can only file text for now. Voice notes and photos are coming.");
    return;
  }

  const chunk = await createChunk(user.id, text, "telegram");
  const done = await processChunk(user.id, chunk.id);
  if (!done) return;

  const parts = [`${KIND_LABEL[done.kind] ?? "📝 Note"} · <b>${esc(done.title ?? "Saved")}</b>`];
  if (done.due_at) {
    const when = new Intl.DateTimeFormat("en-GB", {
      timeZone: user.timezone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(done.due_at));
    parts.push(`I'll remind you ${esc(when)}`);
  }
  if (done.items.length) parts.push(done.items.map((i) => `• ${esc(i.text)}`).join("\n"));
  if (done.tags.length) parts.push(done.tags.map((t) => `#${esc(t)}`).join(" "));
  await sendTelegram(chatId, parts.join("\n"));
}

/** Long-polls getUpdates. Used on a home server, where Telegram can't reach a webhook. */
export async function pollTelegramForever(signal: { stopped: boolean }) {
  // Clear any webhook first, or getUpdates is refused.
  await tg("deleteWebhook", {}).catch(() => {});
  const saved = await queryOne<{ value: string }>(`select value from kv where key = 'telegram_offset'`);
  let offset = saved ? Number(saved.value) : 0;
  console.log(`[mindchunk] telegram polling as @${await getBotUsername()}`);

  while (!signal.stopped) {
    try {
      const updates = await tg<Update[]>("getUpdates", { offset, timeout: 30, allowed_updates: ["message"] }, 40_000);
      for (const u of updates) {
        offset = u.update_id + 1;
        await query(
          `insert into kv (key, value) values ('telegram_offset', $1) on conflict (key) do update set value = excluded.value`,
          [String(offset)],
        );
        await handleUpdate(u).catch((err) => console.error("[mindchunk] telegram update failed", err));
      }
    } catch (err) {
      console.warn("[mindchunk] telegram poll error:", (err as Error).message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
