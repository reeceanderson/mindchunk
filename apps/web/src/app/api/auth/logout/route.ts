import { NextResponse } from "next/server";
import { currentToken, deleteSession, SESSION_COOKIE } from "@/lib/auth";

export async function POST() {
  const token = await currentToken();
  if (token) await deleteSession(token);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
