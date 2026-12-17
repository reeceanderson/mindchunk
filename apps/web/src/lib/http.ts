import "server-only";
import { NextResponse } from "next/server";
import { currentUser, type User } from "./auth";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

/** Wraps a route handler so it only runs for a signed-in user. */
export function withUser<A extends unknown[]>(handler: (user: User, req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A) => {
    const user = await currentUser();
    if (!user) return fail("Not signed in", 401);
    try {
      return await handler(user, req, ...rest);
    } catch (err) {
      console.error(err);
      return fail("Something went wrong", 500);
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<Partial<T>> {
  try {
    return (await req.json()) as Partial<T>;
  } catch {
    return {};
  }
}
