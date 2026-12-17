import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "./auth";
import type { Chunk, ChunkLink } from "./types";

type Store = {
  chunks: Chunk[];
  links: ChunkLink[];
  loaded: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  create: (text: string) => Promise<Chunk>;
  update: (id: string, patch: Partial<Chunk> & { resort?: boolean }) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

/**
 * Shared chunk store for every tab: polls every 15s, every 1.5s while
 * something is still being sorted, and right away when the app comes back
 * to the foreground.
 */
export function ChunksProvider({ children }: { children: React.ReactNode }) {
  const { request, token } = useAuth();
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [links, setLinks] = useState<ChunkLink[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const d = await request<{ chunks: Chunk[]; links: ChunkLink[] }>("/api/chunks");
      setChunks(d.chunks);
      setLinks(d.links);
      busy.current = d.chunks.some((c) => c.status === "processing");
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, [request]);

  const wake = useRef<(ms?: number) => void>(() => {});

  useEffect(() => {
    if (!token) return;
    let alive = true;
    const loop = async () => {
      await refresh();
      if (alive) timer.current = setTimeout(loop, busy.current ? 1500 : 15000);
    };
    // Poll again soon (after a capture, or when the app returns to the foreground).
    wake.current = (ms = 0) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(loop, ms);
    };
    wake.current(0);
    const sub = AppState.addEventListener("change", (st) => st === "active" && wake.current(0));
    return () => {
      alive = false;
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [token, refresh]);

  const create = useCallback(
    async (text: string) => {
      const { chunk } = await request<{ chunk: Chunk }>("/api/chunks", { method: "POST", body: JSON.stringify({ text, source: "app" }) });
      setChunks((cs) => [chunk, ...cs]);
      busy.current = true;
      wake.current(1200);
      return chunk;
    },
    [request],
  );

  const update = useCallback(
    async (id: string, patch: Partial<Chunk> & { resort?: boolean }) => {
      setChunks((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch, ...(patch.resort ? { status: "processing" as const } : {}) } : c)));
      const { chunk } = await request<{ chunk: Chunk }>(`/api/chunks/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      setChunks((cs) => cs.map((c) => (c.id === id ? chunk : c)));
    },
    [request],
  );

  const remove = useCallback(
    async (id: string) => {
      setChunks((cs) => cs.filter((c) => c.id !== id));
      await request(`/api/chunks/${id}`, { method: "DELETE" });
    },
    [request],
  );

  const value = useMemo(
    () => ({ chunks, links, loaded, error, refresh, create, update, remove }),
    [chunks, links, loaded, error, refresh, create, update, remove],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChunks() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useChunks outside ChunksProvider");
  return v;
}
