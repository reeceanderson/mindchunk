import "server-only";
import { query } from "./db";

/** Sends a notification to every Expo push token the user registered from the mobile app. */
export async function sendPush(userId: string, title: string, body: string, data: Record<string, unknown> = {}) {
  const tokens = await query<{ token: string }>(`select token from push_tokens where user_id = $1`, [userId]);
  if (!tokens.length) return;
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(tokens.map((t) => ({ to: t.token, title, body, data, sound: "default" }))),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`expo push ${res.status}`);
  const out = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
  // Forget tokens for uninstalled apps.
  for (const [i, ticket] of (out.data ?? []).entries()) {
    if (ticket.details?.error === "DeviceNotRegistered") {
      await query(`delete from push_tokens where token = $1`, [tokens[i].token]);
    }
  }
}
