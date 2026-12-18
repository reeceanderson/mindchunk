import { NextResponse } from "next/server";
import { normalizeEmail, SESSION_COOKIE, sessionCookieOptions, verifyLoginCode } from "@/lib/auth";
import { body, fail } from "@/lib/http";

export async function POST(req: Request) {
  const { email, code } = await body<{ email: string; code: string }>(req);
  const result = await verifyLoginCode(normalizeEmail(String(email ?? "")), String(code ?? ""));
  if (!result) return fail("That code didn't work. Check it or ask for a new one.", 401);

  // The web app uses the cookie; the mobile app stores the token and sends it as a Bearer header.
  const res = NextResponse.json({ token: result.token, user: result.user });
  res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions(req));
  return res;
}
