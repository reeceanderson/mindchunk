"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CircleArrowUp, Loader2 } from "lucide-react";
import type { Version } from "@/lib/version";
import { api } from "./useChunks";
import { quickVersion, sameVersion, shortCommit, type VersionState } from "./useVersion";

type Phase = { name: "idle" } | { name: "updating"; slow: boolean } | { name: "failed"; error: string };

const POLL_MS = 3000;
// Pulling is done during the check, so a restart normally takes well under a minute.
const SLOW_AFTER_MS = 5 * 60_000;

export function describeVersion(v: Version) {
  if (v.commit === "dev") return "Local build";
  const built = v.builtAt ? new Date(v.builtAt) : null;
  const date = built && !Number.isNaN(built.getTime()) ? ` · built ${built.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "";
  return `${shortCommit(v.commit)}${date}`;
}

/** The Version row's body: up to date, or a new version with an Update button. */
export default function UpdateControls({ version }: { version: VersionState }) {
  const { info, checking, refresh } = version;
  const [phase, setPhase] = useState<Phase>({ name: "idle" });

  if (!info) return <Muted>{checking ? "Checking for updates…" : "Couldn't reach the server."}</Muted>;

  if (!info.updater) {
    return (
      <Muted>
        To update, run <code className="rounded bg-ink-100/5 px-1 py-0.5 font-mono text-[11px] text-ink-200">git pull && docker compose up -d --build</code> on the server. Set
        UPDATER_TOKEN to update from here.
      </Muted>
    );
  }

  if (phase.name === "updating") return <Updating from={info.current} slow={phase.slow} onPhase={setPhase} />;

  async function update() {
    try {
      await api("/api/version", { method: "POST" });
      setPhase({ name: "updating", slow: false });
    } catch (e) {
      setPhase({ name: "failed", error: (e as Error).message });
    }
  }

  const failed = phase.name === "failed" ? <p className="text-xs text-rose-300">Update failed: {phase.error}</p> : null;

  if (info.error) {
    return (
      <div className="space-y-1">
        <p className="text-xs text-rose-300">Couldn&apos;t check for updates: {info.error}</p>
        <CheckAgain checking={checking} onClick={refresh} />
      </div>
    );
  }
  if (!info.check) return <Muted>Checking for updates…</Muted>;

  if (!info.check.updateAvailable) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="flex items-center gap-1 text-k-task">
            <Check className="size-4" /> Up to date
          </span>
          <span className="ml-auto">
            <CheckAgain checking={checking} onClick={refresh} />
          </span>
        </div>
        {failed}
      </div>
    );
  }

  const { latest } = info.check;
  return (
    <div className="space-y-2">
      <div className="rounded-xl bg-accent-soft/40 px-3 py-2 text-sm">
        <div className="font-medium text-ink-100">New version available</div>
        <div className="text-xs text-ink-300">
          {latest.message ?? "No description"} <span className="font-mono text-ink-400">{shortCommit(latest.commit)}</span>
        </div>
      </div>
      <button onClick={update} className="flex h-9 items-center gap-2 rounded-xl bg-accent/20 px-3 text-sm text-ink-100 transition hover:bg-accent/30">
        <CircleArrowUp className="size-4" /> Update
      </button>
      {failed}
    </div>
  );
}

/**
 * Shown while the app restarts. Polls until the server answers with a different version
 * (or the updater says it finished), then reloads the page onto the new one.
 */
function Updating({ from, slow, onPhase }: { from: Version; slow: boolean; onPhase: (p: Phase) => void }) {
  const started = useRef(0);

  useEffect(() => {
    started.current = Date.now();
    let stop = false;
    const tick = async () => {
      const now = await quickVersion();
      if (stop) return;
      const last = now?.status?.lastUpdate;
      if (now && (!sameVersion(now.current, from) || (last?.ok && !now.status?.updating))) {
        window.location.reload();
        return;
      }
      if (last?.ok === false && !now?.status?.updating) {
        onPhase({ name: "failed", error: last.error ?? "unknown error" });
        return;
      }
      if (!slow && Date.now() - started.current > SLOW_AFTER_MS) onPhase({ name: "updating", slow: true });
      timer = setTimeout(tick, POLL_MS);
    };
    let timer = setTimeout(tick, POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [from, slow, onPhase]);

  return (
    <div className="space-y-1 text-sm">
      <div className="flex items-center gap-2 text-ink-200">
        <Loader2 className="size-4 animate-spin text-accent" /> Updating… the app will restart
      </div>
      {slow && <Muted>This is taking longer than usual. Check the updater&apos;s log on the server: docker compose logs updater</Muted>}
    </div>
  );
}

function CheckAgain({ checking, onClick }: { checking: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={checking} className="flex items-center gap-1 text-xs text-ink-400 hover:text-ink-100 disabled:opacity-60">
      {checking && <Loader2 className="size-3 animate-spin" />} Check again
    </button>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-ink-400">{children}</p>;
