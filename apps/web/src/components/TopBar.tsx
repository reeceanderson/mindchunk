"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useTransform, type MotionValue } from "motion/react";
import { Archive, Bell, Check, ChevronDown, LayoutGrid, Search, Settings, SlidersHorizontal, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import { KIND_META, KIND_ORDER, formatWhen, relativeTime } from "./kinds";
import { useNow } from "./useNow";
import type { View } from "./views";
import { placeMenu } from "./fx";

type Props = {
  chunks: Chunk[];
  view: View;
  onView: (v: View) => void;
  search: string;
  onSearch: (s: string) => void;
  kind: string | null;
  onKind: (k: string | null) => void;
  /** Opens a capture's actions card. */
  onFocus: (id: string, e: React.MouseEvent) => void;
  onSettings: () => void;
  updateAvailable: boolean;
  archived: number;
  onArchive: () => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  /** How far the page under the bar has scrolled: the bar shrinks over the first 80 px. */
  scrollY: MotionValue<number>;
};

/** The bar's full and shrunk heights; the views start below it. */
export const BAR_TALL = 64;
export const BAR_SHORT = 48;
export const BAR_TOP = 0;

const VIEWS: { v: View; label: string }[] = [
  { v: "map", label: "Map" },
  { v: "feed", label: "Feed" },
  { v: "calendar", label: "Plan" },
];

type Menu = { which: "kinds" | "soon"; x: number; y: number };

/**
 * A bar across the top, ruled off from the page (desktop and tablet): the app's name, the three
 * views with a red rule under the open one, search, and three buttons that open small menus (kinds,
 * what's coming up) instead of listing everything at once, then archive and settings.
 * It shrinks as the feed scrolls under it.
 */
export default function TopBar({ searchRef, scrollY, ...p }: Props) {
  const now = useNow();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const shrink = useTransform(scrollY, [0, 80], [0, 1], { clamp: true });
  const height = useTransform(shrink, [0, 1], [BAR_TALL, BAR_SHORT]);
  const logo = useTransform(shrink, [0, 1], [1, 0.86]);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of p.chunks) m[c.kind] = (m[c.kind] ?? 0) + 1;
    return m;
  }, [p.chunks]);
  const upcoming = useMemo(
    () =>
      p.chunks
        .filter((c) => c.due_at && !c.done)
        .sort((a, b) => a.due_at!.localeCompare(b.due_at!))
        .slice(0, 8),
    [p.chunks],
  );
  const soon = upcoming.filter((c) => Date.parse(c.due_at!) - now < 24 * 3600_000).length;

  const open = (which: Menu["which"]) => (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu((m) => (m?.which === which ? null : { which, x: r.left + r.width / 2, y: r.bottom }));
  };
  const kindMeta = p.kind ? KIND_META[p.kind] : null;
  const showSearch = searchOpen || !!p.search;

  // Big, easy-to-hit buttons (Fitts's law): 40 px tall, and the whole pill is the target.
  const iconBtn =
    "relative grid size-10 place-items-center rounded-none text-ink-300 transition hover:bg-ink-100/[0.08] hover:text-ink-100 active:scale-95";

  return (
    <>
      <motion.header
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        style={{ height, top: BAR_TOP }}
        className="fixed inset-x-0 z-30 flex items-center gap-2 border-b-2 border-ink-100 bg-paper px-6 max-md:hidden"
      >
        <motion.div style={{ scale: logo }} className="flex shrink-0 origin-left items-center">
          <span className="text-[26px] font-bold leading-none tracking-[-0.045em]">Mindchunk</span>
        </motion.div>

        {/* Views as plain words; a red rule slides under the open one. */}
        <nav aria-label="Views" className="relative flex h-full gap-7 pl-8">
          {VIEWS.map(({ v, label }) => {
            const on = p.view === v;
            return (
              <button
                key={v}
                onClick={() => p.onView(v)}
                aria-current={on ? "page" : undefined}
                className={`relative flex h-full items-center text-[17px] font-semibold tracking-tight transition-colors ${on ? "text-ink-100" : "text-ink-600 hover:text-ink-100"}`}
              >
                {on && (
                  <motion.span
                    layoutId="view-glass"
                    className="absolute inset-x-0 -bottom-0.5 h-[5px] bg-accent"
                    transition={{ type: "spring", stiffness: 600, damping: 44 }}
                  />
                )}
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* Search: an icon that opens into a field. */}
        <motion.div
          layout
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className={`flex h-10 items-center overflow-hidden rounded-none transition-colors ${showSearch ? "w-72 border-b-2 border-ink-100 pl-1 pr-0 focus-within:border-ink-100 max-lg:w-56" : "w-10"}`}
        >
          {showSearch ? (
            <>
              <Search className="size-4 shrink-0 text-ink-400" />
              <input
                ref={searchRef}
                autoFocus={searchOpen && !p.search}
                value={p.search}
                onChange={(e) => p.onSearch(e.target.value)}
                onBlur={() => !p.search && setSearchOpen(false)}
                onKeyDown={(e) => e.key === "Escape" && (p.onSearch(""), setSearchOpen(false), e.currentTarget.blur())}
                placeholder="Search everything"
                className="h-full w-full bg-transparent px-2 text-sm outline-none placeholder:text-ink-600"
              />
              <button onClick={() => (p.onSearch(""), setSearchOpen(false))} className="grid size-8 shrink-0 place-items-center rounded-none text-ink-400 hover:bg-ink-100/10 hover:text-ink-100" aria-label="Clear search">
                <X className="size-3.5" />
              </button>
            </>
          ) : (
            <button
              onClick={() => setSearchOpen(true)}
              onFocus={() => setSearchOpen(true)}
              className={iconBtn}
              aria-label="Search"
              title="Search ( / )"
              ref={(el) => {
                // "/" focuses search even while it's folded up.
                if (el) (searchRef as React.MutableRefObject<HTMLInputElement | null>).current = el as unknown as HTMLInputElement;
              }}
            >
              <Search className="size-[18px]" />
            </button>
          )}
        </motion.div>

        {/* Kinds: one button instead of seven (Hick's law); the choice opens on demand. */}
        <button
          onClick={open("kinds")}
          aria-expanded={menu?.which === "kinds"}
          className={`flex h-10 items-center gap-2 rounded-none border px-3.5 text-sm transition active:scale-95 ${
            kindMeta ? "border-ink-100/20 bg-ink-100/[0.08] text-ink-100" : "border-transparent text-ink-300 hover:bg-ink-100/[0.08] hover:text-ink-100"
          }`}
        >
          {kindMeta ? <kindMeta.icon className="size-4" style={{ color: kindMeta.color }} /> : <SlidersHorizontal className="size-4" />}
          <span className="max-lg:hidden">{kindMeta ? kindMeta.plural : "All kinds"}</span>
          <ChevronDown className={`size-3.5 text-ink-400 transition-transform ${menu?.which === "kinds" ? "rotate-180" : ""}`} />
        </button>

        <button onClick={open("soon")} aria-expanded={menu?.which === "soon"} className={iconBtn} aria-label="Coming up" title="Coming up">
          <Bell className="size-[18px]" />
          {soon > 0 && <span className="absolute right-0 top-0.5 grid h-4 min-w-4 place-items-center rounded-none bg-accent px-1 text-[10px] font-semibold text-paper">{soon}</span>}
        </button>
        <button onClick={p.onArchive} className={iconBtn} aria-label={`Archive (${p.archived})`} title="Archive">
          <Archive className="size-[18px]" />
          {p.archived > 0 && (
            <span className="absolute right-0 top-0.5 grid h-4 min-w-4 place-items-center rounded-none bg-ink-100 px-1 text-[10px] font-medium text-paper">
              {p.archived > 99 ? "99+" : p.archived}
            </span>
          )}
        </button>
        <button onClick={p.onSettings} className={iconBtn} aria-label={p.updateAvailable ? "Settings, update available" : "Settings"} title={p.updateAvailable ? "Update available" : "Settings"}>
          <Settings className="size-[18px]" />
          {p.updateAvailable && <span className="absolute right-2 top-2 size-2 rounded-none bg-accent ring-2 ring-ink-900" />}
        </button>
      </motion.header>

      <AnimatePresence>
        {menu && (
          <BarMenu key={menu.which} menu={menu} onClose={() => setMenu(null)}>
            {menu.which === "kinds" ? (
              <div className="p-1.5">
                {[null, ...KIND_ORDER].map((k) => {
                  const m = k ? KIND_META[k] : null;
                  const on = p.kind === k;
                  return (
                    <button
                      key={k ?? "all"}
                      onClick={() => {
                        p.onKind(k);
                        setMenu(null);
                      }}
                      className={`flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm transition ${on ? "bg-ink-100/[0.08] text-ink-100" : "text-ink-300 hover:bg-ink-100/[0.05] hover:text-ink-100"}`}
                    >
                      {m ? <m.icon className="size-4" style={{ color: m.color }} /> : <LayoutGrid className="size-4 text-ink-400" />}
                      {m ? m.plural : "All kinds"}
                      <span className="ml-auto text-xs tabular-nums text-ink-400">{k ? (counts[k] ?? 0) : p.chunks.length}</span>
                      <Check className={`size-3.5 ${on ? "text-accent" : "invisible"}`} />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-1.5">
                <div className="px-3 pb-1 pt-2 text-[11px] font-medium text-ink-400">Coming up</div>
                {upcoming.length === 0 ? (
                  <p className="px-3 pb-3 pt-1 text-sm text-ink-400">Nothing scheduled. Try “call mum tomorrow at 6pm”.</p>
                ) : (
                  upcoming.map((c) => {
                    const overdue = Date.parse(c.due_at!) < now;
                    return (
                      <button
                        key={c.id}
                        onClick={(e) => {
                          setMenu(null);
                          p.onFocus(c.id, e);
                        }}
                        className="w-full rounded-xl px-3 py-2 text-left transition hover:bg-ink-100/[0.05]"
                      >
                        <div className="truncate text-sm text-ink-100">{c.title ?? c.raw}</div>
                        <div className={`text-xs ${overdue ? "text-rose-300" : "text-k-reminder/90"}`} title={formatWhen(c.due_at!)}>
                          {overdue ? "Overdue · " : ""}
                          {relativeTime(c.due_at!, now)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </BarMenu>
        )}
      </AnimatePresence>
    </>
  );
}

/** A small menu that grows out of the button that opened it (origin-aware). */
function BarMenu({ menu, onClose, children }: { menu: Menu; onClose: () => void; children: React.ReactNode }) {
  const w = menu.which === "kinds" ? 248 : 300;
  const style = placeMenu({ x: menu.x, y: menu.y }, w, 0);
  return (
    <>
      <div className="fixed inset-0 z-40" onPointerDown={onClose} />
      <motion.div
        role="menu"
        initial={{ opacity: 0, scale: 0.85, filter: "blur(6px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale: 0.9, filter: "blur(4px)" }}
        transition={{ type: "spring", stiffness: 520, damping: 34 }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        style={{ ...style, width: w, transformOrigin: `${menu.x - (style.left as number)}px 0px` }}
        className="glass-menu fixed z-50 max-h-[70vh] overflow-y-auto rounded-2xl"
      >
        {children}
      </motion.div>
    </>
  );
}
