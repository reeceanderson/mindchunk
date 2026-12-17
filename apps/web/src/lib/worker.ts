import "server-only";
import { query } from "./db";
import { sendPush } from "./push";
import { pollTelegramForever, sendTelegram, telegramEnabled } from "./telegram";
import { processChunk } from "./chunks";

/**
 * Sends every reminder that has come due. Claims rows first (pending → sending)
 * so two processes never send the same reminder twice.
 */
export async function fireDueReminders(): Promise<number> {
  const due = await query<{ id: string; user_id: string; title: string | null; raw: string; telegram_chat_id: string | null }>(
    `update chunks c set remind_status = 'sending'
       from users u
      where u.id = c.user_id and c.remind_status = 'pending' and c.due_at <= now() and c.done = false
      returning c.id, c.user_id, c.title, c.raw, u.telegram_chat_id`,
  );
  for (const r of due) {
    const title = r.title ?? r.raw.slice(0, 80);
    const sent: string[] = [];
    try {
      if (r.telegram_chat_id && telegramEnabled()) {
        await sendTelegram(r.telegram_chat_id, `⏰ <b>Reminder</b>\n${title.replace(/</g, "&lt;")}`);
        sent.push("telegram");
      }
    } catch (err) {
      console.warn("[mindchunk] telegram reminder failed", (err as Error).message);
    }
    try {
      await sendPush(r.user_id, "⏰ Reminder", title, { chunkId: r.id });
      sent.push("push");
    } catch (err) {
      console.warn("[mindchunk] push reminder failed", (err as Error).message);
    }
    // "sent" even with no channel: the web app shows it as due either way.
    await query(`update chunks set remind_status = 'sent' where id = $1`, [r.id]);
  }
  return due.length;
}

/** Re-runs sorting for chunks left in "processing" (e.g. the server restarted mid-job). */
async function retryStuck() {
  const stuck = await query<{ id: string; user_id: string }>(
    `select id, user_id from chunks where status = 'processing' and created_at < now() - interval '2 minutes' limit 10`,
  );
  for (const s of stuck) await processChunk(s.user_id, s.id);
}

const g = globalThis as unknown as { __mindWorker?: { stopped: boolean } };

/** Starts the in-process background loops once per server process. */
export function startWorker() {
  if (g.__mindWorker || process.env.DISABLE_WORKER === "true") return;
  const signal = { stopped: false };
  g.__mindWorker = signal;

  const tick = async () => {
    try {
      await fireDueReminders();
      await retryStuck();
    } catch (err) {
      console.error("[mindchunk] worker tick failed", err);
    }
  };
  setTimeout(tick, 3000);
  setInterval(tick, 20_000);

  if (telegramEnabled() && (process.env.TELEGRAM_MODE ?? "polling") === "polling") {
    void pollTelegramForever(signal);
  }
  console.log("[mindchunk] background worker started");
}
