import { createLoginCode, isValidEmail, normalizeEmail } from "@/lib/auth";
import { sendLoginCode } from "@/lib/email";
import { body, fail, json } from "@/lib/http";

export async function POST(req: Request) {
  const { email } = await body<{ email: string }>(req);
  const e = normalizeEmail(String(email ?? ""));
  if (!isValidEmail(e)) return fail("Enter a valid email address");

  const allow = process.env.ALLOWED_EMAILS?.split(",").map(normalizeEmail).filter(Boolean);
  if (allow?.length && !allow.includes(e)) return fail("This email isn't allowed on this server", 403);

  const code = await createLoginCode(e);
  try {
    await sendLoginCode(e, code);
  } catch (err) {
    console.error(err);
    return fail("Couldn't send the email. Try again.", 502);
  }
  return json({ ok: true, emailed: Boolean(process.env.RESEND_API_KEY) });
}
