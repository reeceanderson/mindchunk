"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, CalendarDays, ChevronDown, LayoutGrid, Network, Search, Settings, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import { KIND_META, KIND_ORDER, formatWhen, relativeTime, tagColor } from "./kinds";
import { useNow } from "./useNow";
import type { View } from "./views";
import type { OpenMenu } from "./ContextMenu";

export type { View } from "./views";

type Props = {
  chunks: Chunk[];
  view: View;
  onView: (v: View) => void;
  search: string;
  onSearch: (s: string) => void;
  kind: string | null;
  onKind: (k: string | null) => void;
  tag: string | null;
  onTag: (t: string | null) => void;
  /** Opens a capture's actions card. */
  onFocus: (id: string, e: React.MouseEvent) => void;
  onSettings: () => void;
  /** Shows a dot on the gear when a newer version can be installed. */
  updateAvailable: boolean;
  /** How many done captures are in the archive. */
  archived: number;
  onArchive: () => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  collapsed: boolean;
  onCollapsed: (c: boolean) => void;
  onMenu: OpenMenu;
};

export default function Sidebar({ searchRef, collapsed, onCollapsed, ...p }: Props) {
  const now = useNow();
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of p.chunks) m[c.kind] = (m[c.kind] ?? 0) + 1;
    return m;
  }, [p.chunks]);

  const tags = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of p.chunks) for (const t of c.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  }, [p.chunks]);

  const upcoming = useMemo(
    () =>
      p.chunks
        .filter((c) => c.due_at && !c.done)
        .sort((a, b) => a.due_at!.localeCompare(b.due_at!))
        .slice(0, 6),
    [p.chunks],
  );

  return (
    <motion.aside
      initial={{ opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="glass pointer-events-auto absolute left-4 top-4 z-20 flex max-md:hidden max-h-[calc(100%-8rem)] w-64 flex-col rounded-3xl"
    >
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <div className="relative grid size-7 place-items-center">
          <span className="absolute inset-0 animate-breathe rounded-full bg-accent/40 blur-md" />
          <span className="relative size-3 rounded-full bg-gradient-to-br from-white to-accent" />
        </div>
        <span className="font-semibold tracking-tight">Mindchunk</span>
        <button
          onClick={p.onArchive}
          className="relative ml-auto rounded-lg p-1.5 text-ink-400 transition hover:bg-white/5 hover:text-ink-100"
          aria-label={`Archive (${p.archived})`}
          title="Archive"
        >
          <Archive className="size-4" />
          {p.archived > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-ink-600 px-0.5 text-[9px] font-medium text-ink-100">
              {p.archived > 99 ? "99+" : p.archived}
            </span>
          )}
        </button>
        <button
          onClick={p.onSettings}
          className="relative rounded-lg p-1.5 text-ink-400 transition hover:bg-white/5 hover:text-ink-100"
          aria-label={p.updateAvailable ? "Settings, update available" : "Settings"}
          title={p.updateAvailable ? "Update available" : "Settings"}
        >
          <Settings className="size-4" />
          {p.updateAvailable && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-accent ring-2 ring-ink-900" />}
        </button>
        <button
          onClick={() => onCollapsed(!collapsed)}
          className="rounded-lg p-1.5 text-ink-400 transition hover:bg-white/5 hover:text-ink-100"
          aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
        >
          <motion.span animate={{ rotate: collapsed ? 0 : 180 }} className="block">
            <ChevronDown className="size-4" />
          </motion.span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-0 flex-col overflow-hidden"
          >
            <div className="px-3">
              <div className="relative grid grid-cols-3 rounded-xl bg-ink-900/80 p-1 text-sm">
                {(["map", "feed", "calendar"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => p.onView(v)}
                    className="relative z-10 flex items-center justify-center gap-1.5 py-1.5 capitalize text-ink-300 transition data-[on=true]:text-ink-100"
                    data-on={p.view === v}
                  >
                    {p.view === v && (
                      <motion.span
                        layoutId="view-pill"
                        className="absolute inset-0 -z-10 rounded-lg bg-ink-700"
                        transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      />
                    )}
                    {v === "map" ? <Network className="size-3.5" /> : v === "feed" ? <LayoutGrid className="size-3.5" /> : <CalendarDays className="size-3.5" />}
                    {v === "calendar" ? "Plan" : v}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex items-center gap-2 rounded-xl border border-ink-700/80 bg-ink-900/60 px-3 transition focus-within:border-accent/60">
                <Search className="size-3.5 text-ink-400" />
                <input
                  ref={searchRef}
                  value={p.search}
                  onChange={(e) => p.onSearch(e.target.value)}
                  placeholder="Search"
                  className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-ink-600"
                />
                {p.search && (
                  <button onClick={() => p.onSearch("")} className="text-ink-400 hover:text-ink-100" aria-label="Clear search">
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="scroll-thin mt-3 flex-1 space-y-5 overflow-y-auto px-3 pb-4">
              <section>
                <h3 className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">Kinds</h3>
                <div className="space-y-0.5">
                  {KIND_ORDER.map((k) => {
                    const m = KIND_META[k];
                    const on = p.kind === k;
                    return (
                      <button
                        key={k}
                        onClick={() => p.onKind(on ? null : k)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition ${on ? "bg-white/[0.07] text-ink-100" : "text-ink-300 hover:bg-white/[0.04]"}`}
                      >
                        <m.icon className="size-3.5" style={{ color: m.color }} />
                        {m.plural}
                        <span className="ml-auto text-xs tabular-nums text-ink-400">{counts[k] ?? 0}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {tags.length > 0 && (
                <section>
                  <h3 className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">Tags</h3>
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {tags.map(([t, n]) => {
                      const on = p.tag === t;
                      return (
                        <motion.button
                          key={t}
                          layout
                          whileTap={{ scale: 0.94 }}
                          onClick={() => p.onTag(on ? null : t)}
                          className="rounded-full border px-2 py-0.5 text-xs transition"
                          style={{
                            color: tagColor(t),
                            borderColor: tagColor(t, on ? 0.7 : 0.2),
                            background: tagColor(t, on ? 0.18 : 0.05),
                          }}
                        >
                          #{t} <span className="text-ink-400">{n}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section>
                <h3 className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">Coming up</h3>
                {upcoming.length === 0 ? (
                  <p className="px-1 text-xs text-ink-600">No reminders yet. Try “call mum tomorrow at 6pm”.</p>
                ) : (
                  <ul className="space-y-1">
                    <AnimatePresence initial={false}>
                      {upcoming.map((c) => {
                        const overdue = new Date(c.due_at!).getTime() < now;
                        return (
                          <motion.li
                            key={c.id}
                            layout
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8 }}
                          >
                            <button
                              onClick={(e) => p.onFocus(c.id, e)}
                              className="w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.04]"
                            >
                              <div className="truncate text-sm text-ink-200">{c.title ?? c.raw}</div>
                              <div className={`text-xs ${overdue ? "text-rose-300" : "text-k-reminder/80"}`} title={formatWhen(c.due_at!)}>
                                {overdue ? "Overdue · " : ""}
                                {relativeTime(c.due_at!, now)}
                              </div>
                            </button>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                )}
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.aside>
  );
}
