import { timingSafeEqual } from "node:crypto";
import { handleUpdate } from "@/lib/telegram";

/** Only used when TELEGRAM_MODE=webhook. Point it here with setWebhook + secret_token. */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const given = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await req.json();
  // Answer Telegram quickly; sorting can take a while on free models.
  void handleUpdate(update).catch((err) => console.error("[mindchunk] webhook update failed", err));
  return new Response("ok");
}
