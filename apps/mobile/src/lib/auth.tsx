import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "./types";

const SERVER_KEY = "mindchunk.server";
const TOKEN_KEY = "mindchunk.token";

type Auth = {
  ready: boolean;
  server: string | null;
  token: string | null;
  user: User | null;
  signIn: (server: string, token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  /** fetch() against the user's server with their session; throws on non-2xx. */
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
};

const Ctx = createContext<Auth | null>(null);

export function normalizeServer(input: string) {
  let s = input.trim().replace(/\/+$/, "");
  if (s && !/^https?:\/\//i.test(s)) s = `http://${s}`;
  return s;
}

/** Calls the server without a session (used during sign-in). */
export async function publicRequest<T>(server: string, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${server}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Server answered ${res.status}`);
  return data as T;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [server, setServer] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    (async () => {
      const [s, t] = await Promise.all([SecureStore.getItemAsync(SERVER_KEY), SecureStore.getItemAsync(TOKEN_KEY)]);
      setServer(s);
      setToken(t);
      setReady(true);
    })();
  }, []);

  const signOut = useCallback(async () => {
    if (server && token) {
      fetch(`${server}/api/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, [server, token]);

  const request = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (!server || !token) throw new Error("Not signed in");
      const res = await fetch(`${server}${path}`, {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
      });
      if (res.status === 401) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        setToken(null);
        throw new Error("Signed out");
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Server answered ${res.status}`);
      return data as T;
    },
    [server, token],
  );

  const signIn = useCallback(async (s: string, t: string, u: User) => {
    await SecureStore.setItemAsync(SERVER_KEY, s);
    await SecureStore.setItemAsync(TOKEN_KEY, t);
    setServer(s);
    setToken(t);
    setUser(u);
  }, []);

  // Load the profile once a session exists.
  useEffect(() => {
    if (!token || user) return;
    // Async: setUser runs after the response, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    request<{ user: User }>("/api/me")
      .then((d) => setUser(d.user))
      .catch(() => {});
  }, [token, user, request]);

  const value = useMemo(() => ({ ready, server, token, user, signIn, signOut, request }), [ready, server, token, user, signIn, signOut, request]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
