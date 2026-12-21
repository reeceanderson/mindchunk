"use client";

import { useCallback, useEffect, useState } from "react";
import type { CheckResult, UpdaterStatus, Version } from "@/lib/version";
import { api } from "./useChunks";

export type VersionInfo = { current: Version; updater: boolean; check?: CheckResult; error?: string };
export type QuickVersion = { current: Version; updater: boolean; status?: UpdaterStatus | null };

// The server caches the registry check, so this mostly costs nothing.
const EVERY_MS = 30 * 60_000;

/** The running version and whether a newer one is available, checked on load and every 30 minutes. */
export function useVersion() {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async (refresh = false) => {
    setChecking(true);
    try {
      setInfo(await api<VersionInfo>(`/api/version${refresh ? "?refresh=1" : ""}`));
    } catch {
      // Offline or signed out; try again next time.
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => load(), 0);
    const t = setInterval(() => load(), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  return { info, checking, refresh: () => load(true), updateAvailable: Boolean(info?.check?.updateAvailable) };
}

export type VersionState = ReturnType<typeof useVersion>;

export const shortCommit = (commit: string | null | undefined) => (!commit ? "unknown" : commit === "dev" ? "dev" : commit.slice(0, 7));

export const sameVersion = (a: Version, b: Version) => a.commit === b.commit && a.builtAt === b.builtAt;

/**
 * Asks the server how things stand while it restarts. Uses plain fetch: during the
 * restart the server (or nginx in front of it) answers with errors or nothing at all.
 */
export async function quickVersion(): Promise<QuickVersion | null> {
  try {
    const res = await fetch("/api/version?quick=1", { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as QuickVersion;
  } catch {
    return null;
  }
}
