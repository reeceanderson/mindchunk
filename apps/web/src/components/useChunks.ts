"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Chunk, ChunkLink } from "@/lib/chunks";

export type { Chunk, ChunkLink };

/** A fixed time picked in the calendar, kept even if the text names none. */
export type Schedule = { due_at: string; ends_at?: string | null; all_day?: boolean };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 401) {
    window.location.replace("/login");
    throw new Error("signed out");
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data as T;
}

/**
 * All of the user's chunks, kept fresh by polling: every 15s normally,
 * every 1.5s while something is still being sorted.
 */
export function useChunks() {
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [links, setLinks] = useState<ChunkLink[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunksRef = useRef(chunks);
  chunksRef.current = chunks;

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ chunks: Chunk[]; links: ChunkLink[] }>("/api/chunks");
      setChunks(data.chunks);
      setLinks(data.links);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const loop = async () => {
      await refresh();
      if (!alive) return;
      const busy = chunksRef.current.some((c) => c.status === "processing");
      timer.current = setTimeout(loop, busy ? 1500 : 15000);
    };
    loop();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const kick = useCallback(() => {
    // Restart the poll loop soon so a new "processing" chunk is picked up quickly.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async function tick() {
      await refresh();
      const busy = chunksRef.current.some((c) => c.status === "processing");
      timer.current = setTimeout(tick, busy ? 1500 : 15000);
    }, 1200);
  }, [refresh]);

  const create = useCallback(
    async (text: string, schedule?: Schedule, images: string[] = [], parentId?: string) => {
      const { chunk } = await api<{ chunk: Chunk }>("/api/chunks", {
        method: "POST",
        body: JSON.stringify({ text, source: "web", ...schedule, ...(images.length ? { images } : {}), ...(parentId ? { parent_id: parentId } : {}) }),
      });
      setChunks((cs) => [chunk, ...cs]);
      kick();
      return chunk;
    },
    [kick],
  );

  const update = useCallback(async (id: string, patch: Partial<Chunk> & { resort?: boolean }) => {
    setChunks((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch, ...(patch.resort ? { status: "processing" as const } : {}) } : c)));
    const { chunk } = await api<{ chunk: Chunk }>(`/api/chunks/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
    setChunks((cs) => cs.map((c) => (c.id === id ? chunk : c)));
    if (patch.resort) refresh();
    // A new link's preview is fetched in the background: look again soon.
    if (patch.url) for (const ms of [3000, 8000]) setTimeout(refresh, ms);
    return chunk;
  }, [refresh]);

  /** Has the AI write a capture's description (for ones saved before descriptions existed). */
  const describe = useCallback(async (id: string) => {
    const { chunk } = await api<{ chunk: Chunk }>(`/api/chunks/${id}/describe`, { method: "POST" });
    setChunks((cs) => cs.map((c) => (c.id === id ? { ...c, description: chunk.description } : c)));
    return chunk;
  }, []);

  const remove = useCallback(async (id: string) => {
    setChunks((cs) => cs.filter((c) => c.id !== id));
    setLinks((ls) => ls.filter((l) => l.a !== id && l.b !== id));
    await api(`/api/chunks/${id}`, { method: "DELETE" });
  }, []);

  const connect = useCallback(async (a: string, b: string, connected: boolean) => {
    const [x, y] = [a, b].sort();
    setLinks((ls) =>
      connected
        ? [...ls.filter((l) => !(l.a === x && l.b === y)), { a: x, b: y, reason: null, created_by: "user" }]
        : ls.filter((l) => !(l.a === x && l.b === y)),
    );
    await api("/api/links", { method: "POST", body: JSON.stringify({ a, b, connected }) });
  }, []);

  const removeTag = useCallback(async (tag: string) => {
    setChunks((cs) => cs.map((c) => (c.tags.includes(tag) ? { ...c, tags: c.tags.filter((t) => t !== tag) } : c)));
    const { removed } = await api<{ removed: number }>("/api/tags", { method: "DELETE", body: JSON.stringify({ tag }) });
    return removed;
  }, []);

  return { chunks, links, loaded, error, refresh, create, update, describe, remove, connect, removeTag };
}

export { api };
