import { fireDueReminders } from "@/lib/worker";

/**
 * For serverless hosting, where no background loop runs: call this every minute
 * with `Authorization: Bearer $CRON_SECRET`. On a normal server the built-in worker does it.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
  return Response.json({ sent: await fireDueReminders() });
}
