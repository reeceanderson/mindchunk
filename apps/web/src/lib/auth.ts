import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { query, queryOne } from "./db";

export const SESSION_COOKIE = "mc_session";
const SESSION_DAYS = 60;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export type User = {
  id: string;
  email: string;
  name: string | null;
  timezone: string;
  telegram_chat_id: string | null;
};

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

/** Creates (or replaces) a 6-digit sign-in code for this email and returns it. */
export async function createLoginCode(email: string): Promise<string> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await query(
    `insert into login_codes (email, code_hash, attempts, expires_at)
     values ($1, $2, 0, now() + ($3 || ' minutes')::interval)
     on conflict (email) do update set code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at`,
    [email, sha256(`${email}:${code}`), String(CODE_MINUTES)],
  );
  return code;
}

/** Checks a code; on success, creates the user if needed and returns a new session token. */
export async function verifyLoginCode(email: string, code: string): Promise<{ token: string; user: User } | null> {
  const row = await queryOne<{ code_hash: string; attempts: number; expired: boolean }>(
    `select code_hash, attempts, expires_at < now() as expired from login_codes where email = $1`,
    [email],
  );
  if (!row || row.expired || row.attempts >= MAX_ATTEMPTS) return null;

  const expected = Buffer.from(row.code_hash, "hex");
  const given = Buffer.from(sha256(`${email}:${code.trim()}`), "hex");
  if (!timingSafeEqual(expected, given)) {
    await query(`update login_codes set attempts = attempts + 1 where email = $1`, [email]);
    return null;
  }
  await query(`delete from login_codes where email = $1`, [email]);

  const user = (await queryOne<User>(
    `insert into users (email) values ($1)
     on conflict (email) do update set email = excluded.email
     returning id, email, name, timezone, telegram_chat_id`,
    [email],
  ))!;

  const token = randomBytes(32).toString("base64url");
  await query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + ($3 || ' days')::interval)`,
    [sha256(token), user.id, String(SESSION_DAYS)],
  );
  return { token, user };
}

export async function userFromToken(token: string | undefined | null): Promise<User | null> {
  if (!token) return null;
  return queryOne<User>(
    `select u.id, u.email, u.name, u.timezone, u.telegram_chat_id
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
}

export async function deleteSession(token: string) {
  await query(`delete from sessions where token_hash = $1`, [sha256(token)]);
}

/** Reads the session from the cookie (web) or an `Authorization: Bearer` header (mobile app). */
export async function currentToken(): Promise<string | null> {
  const auth = (await headers()).get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function currentUser(): Promise<User | null> {
  return userFromToken(await currentToken());
}

/**
 * The cookie is HTTPS-only whenever the request came over HTTPS (directly or through
 * a proxy such as Tailscale serve, Caddy or a Cloudflare Tunnel). Over plain http on
 * a home network (http://192.168.x.x:3000) a Secure cookie would be dropped by the
 * browser and sign-in would loop, so it is left off there.
 * COOKIE_SECURE=true or false overrides the guess.
 */
export function sessionCookieOptions(req: Request) {
  const forced = process.env.COOKIE_SECURE;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? new URL(req.url).protocol.replace(":", "");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: forced ? forced === "true" : proto === "https",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}
