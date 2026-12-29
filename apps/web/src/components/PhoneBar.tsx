"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, Search, Settings, SlidersHorizontal, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import { KIND_META, KIND_ORDER, formatWhen, relativeTime, tagColor } from "./kinds";
import { useNow } from "./useNow";
import type { View } from "./views";
import Sheet from "./Sheet";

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
  /** Shows a dot on the filters button and the Settings row when a newer version can be installed. */
  updateAvailable: boolean;
  archived: number;
  onArchive: () => void;
};

const TITLES: Record<View, string> = { map: "Map", feed: "Feed", calendar: "Plan" };

/**
 * The phone layout's header, in place of the floating sidebar: the view switch is
 * always one tap away, search opens in place, and the rest lives in a filters sheet.
 * It publishes its height as --bar-h so the views can start below it.
 */
export default function PhoneBar(p: Props) {
  const ref = useRef<HTMLElement>(null);
  const [searching, setSearching] = useState(Boolean(p.search));
  const [filters, setFilters] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--bar-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of p.chunks) m[c.kind] = (m[c.kind] ?? 0) + 1;
    return m;
  }, [p.chunks]);
  const activeFilters = (p.kind ? 1 : 0) + (p.tag ? 1 : 0);

  return (
    <>
      <header
        ref={ref}
        className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-ink-950 from-70% to-transparent px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] md:hidden"
      >
        <div className="pointer-events-auto flex items-center gap-2">
          <h1 className="flex-1 text-[28px] font-bold tracking-tight">{TITLES[p.view]}</h1>
          <button
            onClick={() => {
              if (searching) p.onSearch("");
              setSearching(!searching);
            }}
            aria-label={searching ? "Close search" : "Search"}
            aria-expanded={searching}
            className="grid size-11 place-items-center rounded-full border border-ink-700 bg-ink-850 text-ink-200"
          >
            {searching ? <X className="size-[18px]" /> : <Search className="size-[18px]" />}
          </button>
          <button
            onClick={() => setFilters(true)}
            aria-label={(activeFilters ? `Filters, ${activeFilters} on` : "Filters") + (p.updateAvailable ? ", update available" : "")}
            className="relative grid size-11 place-items-center rounded-full border border-ink-700 bg-ink-850 text-ink-200"
          >
            <SlidersHorizontal className="size-[18px]" />
            {p.updateAvailable && <span className="absolute bottom-0.5 right-0.5 size-2.5 rounded-full bg-accent ring-2 ring-ink-850" />}
            {activeFilters > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-ink-950">{activeFilters}</span>
            )}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {searching && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="pointer-events-auto overflow-hidden"
            >
              <div className="mt-3 flex h-11 items-center gap-2 rounded-xl border border-ink-700 bg-ink-850 px-3 focus-within:border-accent/60">
                <Search className="size-4 text-ink-400" />
                <input
                  autoFocus
                  value={p.search}
                  onChange={(e) => p.onSearch(e.target.value)}
                  placeholder="Search everything"
                  aria-label="Search"
                  className="h-full w-full bg-transparent outline-none placeholder:text-ink-600"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div role="tablist" aria-label="View" className="pointer-events-auto mt-3 grid grid-cols-3 gap-1 rounded-[14px] border border-ink-700 bg-ink-850 p-1">
          {(["map", "feed", "calendar"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={p.view === v}
              onClick={() => p.onView(v)}
              className="relative z-10 h-9 rounded-[10px] text-sm font-medium text-ink-300 transition aria-selected:font-semibold aria-selected:text-ink-100"
            >
              {p.view === v && (
                <motion.span layoutId="phone-view-pill" className="absolute inset-0 -z-10 rounded-[10px] bg-ink-700" transition={{ type: "spring", stiffness: 500, damping: 35 }} />
              )}
              {TITLES[v]}
            </button>
          ))}
        </div>

        {p.view !== "map" && (
          <div className="pointer-events-auto -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            <Chip on={!p.kind} onClick={() => p.onKind(null)}>
              All {p.chunks.length}
            </Chip>
            {KIND_ORDER.filter((k) => counts[k]).map((k) => (
              <Chip key={k} on={p.kind === k} onClick={() => p.onKind(p.kind === k ? null : k)}>
                {KIND_META[k].plural} {counts[k]}
              </Chip>
            ))}
          </div>
        )}
      </header>

      <AnimatePresence>
        {filters && (
          <Sheet label="Filters" onClose={() => setFilters(false)}>
            <Filters {...p} counts={counts} onDone={() => setFilters(false)} />
          </Sheet>
        )}
      </AnimatePresence>
    </>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`h-[34px] shrink-0 rounded-full px-3.5 text-[13px] transition ${on ? "bg-ink-100 font-semibold text-ink-950" : "border border-ink-700 bg-ink-850 text-ink-200"}`}
    >
      {children}
    </button>
  );
}

function Filters(p: Props & { counts: Record<string, number>; onDone: () => void }) {
  const now = useNow();
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of p.chunks) for (const t of c.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
  }, [p.chunks]);
  const upcoming = useMemo(
    () => p.chunks.filter((c) => c.due_at && !c.done).sort((a, b) => a.due_at!.localeCompare(b.due_at!)).slice(0, 5),
    [p.chunks],
  );
  return (
    <>
      <div className="flex items-center gap-1 px-4 pb-2">
        <h2 className="flex-1 text-xl font-semibold">Filters</h2>
        <button
          onClick={() => {
            p.onKind(null);
            p.onTag(null);
            p.onSearch("");
          }}
          className="h-11 px-3 text-[15px] text-ink-400"
        >
          Reset
        </button>
        <button onClick={p.onDone} className="h-11 rounded-[14px] bg-ink-100 px-4 text-[15px] font-semibold text-ink-950">
          Done
        </button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-2">
        <section>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-400">Kinds</h3>
          <div className="overflow-hidden rounded-2xl bg-ink-800 [&>*+*]:border-t [&>*+*]:border-ink-700/70">
            {KIND_ORDER.map((k) => {
              const m = KIND_META[k];
              const on = p.kind === k;
              return (
                <button key={k} aria-pressed={on} onClick={() => p.onKind(on ? null : k)} className={`flex h-12 w-full items-center gap-3 px-3.5 text-left text-[15px] ${on ? "bg-white/[0.06]" : ""}`}>
                  <m.icon className="size-4" style={{ color: m.color }} />
                  <span className="flex-1">{m.plural}</span>
                  <span className="text-[13px] text-ink-400">{p.counts[k] ?? 0}</span>
                  {on && <span className="text-sm text-ink-100">✓</span>}
                </button>
              );
            })}
          </div>
        </section>

        {tags.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-400">Tags</h3>
            <div className="flex flex-wrap gap-2">
              {tags.map(([t, n]) => {
                const on = p.tag === t;
                return (
                  <button
                    key={t}
                    aria-pressed={on}
                    onClick={() => p.onTag(on ? null : t)}
                    className="h-9 rounded-full border px-3 text-sm"
                    style={{ color: tagColor(t), borderColor: tagColor(t, on ? 0.8 : 0.3), background: tagColor(t, on ? 0.2 : 0.07) }}
                  >
                    #{t} <span className="text-ink-400">{n}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-400">Coming up</h3>
          {upcoming.length === 0 ? (
            <p className="text-sm text-ink-400">Nothing scheduled.</p>
          ) : (
            <div className="overflow-hidden rounded-2xl bg-ink-800 [&>*+*]:border-t [&>*+*]:border-ink-700/70">
              {upcoming.map((c) => {
                const overdue = Date.parse(c.due_at!) < now;
                return (
                  <button
                    key={c.id}
                    onClick={(e) => {
                      p.onDone();
                      p.onFocus(c.id, e);
                    }}
                    className="block w-full px-3.5 py-2.5 text-left"
                  >
                    <div className="truncate text-[15px]">{c.title ?? c.raw}</div>
                    <div className={`text-[13px] ${overdue ? "text-rose-300" : "text-k-reminder"}`} title={formatWhen(c.due_at!)}>
                      {overdue ? "Overdue · " : ""}
                      {relativeTime(c.due_at!, now)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <button
          onClick={() => {
            p.onDone();
            p.onArchive();
          }}
          className="mb-2 flex h-12 w-full items-center gap-3 rounded-2xl bg-ink-800 px-3.5 text-[15px] text-ink-200"
        >
          <Archive className="size-4" /> Archive
          <span className="ml-auto text-sm text-ink-400">{p.archived}</span>
        </button>
        <button
          onClick={() => {
            p.onDone();
            p.onSettings();
          }}
          className="flex h-12 w-full items-center gap-3 rounded-2xl bg-ink-800 px-3.5 text-[15px] text-ink-200"
        >
          <Settings className="size-4" /> Settings
          {p.updateAvailable && (
            <span className="ml-auto flex items-center gap-1.5 text-sm text-accent">
              <span className="size-2 rounded-full bg-accent" /> Update available
            </span>
          )}
        </button>
      </div>
    </>
  );
}
