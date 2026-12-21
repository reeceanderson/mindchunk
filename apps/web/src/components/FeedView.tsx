"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Loader2, MoreHorizontal } from "lucide-react";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";

type OpenMenuEvent = (e: Parameters<OpenMenu>[0]) => void;
import { domainOf, formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";
import { cleanTag, groupByTag, leaveGroupTags, suggestTag, withFront } from "./groups";

type Props = {
  chunks: Chunk[];
  selectedId: string | null;
  sidebarOpen: boolean;
  onMenu: OpenMenu;
  /** Saves a chunk's new tag list; the first tag decides its group. */
  onRetag: (id: string, tags: string[]) => void;
  onToast: (text: string) => void;
  /** Ticks a list item on or off right from the card. */
  onItems: (id: string, items: Chunk["items"]) => void;
};

type Naming = { a: string; b: string; x: number; y: number; value: string };

/**
 * Everything as cards, newest first, grouped by tag into tinted boxes, each a masonry
 * that reflows smoothly; cards with no group sit loose below. Cards can be dragged into
 * a group, out of one (onto the loose cards), or onto a loose card to start a new group.
 */
const COLUMN_QUERIES: [string, number][] = [
  ["(min-width: 96rem)", 4],
  ["(min-width: 80rem)", 3],
  ["(min-width: 40rem)", 2],
];

function subscribeColumns(cb: () => void) {
  const mqs = COLUMN_QUERIES.map(([q]) => window.matchMedia(q));
  mqs.forEach((m) => m.addEventListener("change", cb));
  return () => mqs.forEach((m) => m.removeEventListener("change", cb));
}

/** Roughly how tall a card will be, from what it shows: title lines, checklist, chips. */
function cardHeight(c: Chunk) {
  const title = (c.title ?? c.raw).length;
  const items = Math.min(c.items.length, 6);
  return (
    76 +
    22 * Math.max(1, Math.ceil(title / 36)) +
    (items ? 8 + 28 * items + (c.items.length > 6 ? 20 : 0) : 0) +
    (c.due_at || c.url || c.tags.length ? 32 : 0)
  );
}

/**
 * Which column each card goes in: in order, each into the shortest column so far
 * (the leftmost on a tie). Cards of the same height fill row by row: 1 2 3 / 4 5 6.
 */
function placeInColumns(chunks: Chunk[], columns: number) {
  const heights = new Array<number>(columns).fill(0);
  const out = new Map<string, number>();
  for (const c of chunks) {
    let col = 0;
    for (let k = 1; k < columns; k++) if (heights[k] < heights[col] - 1) col = k;
    out.set(c.id, col);
    heights[col] += cardHeight(c);
  }
  return out;
}

/** How many card columns fit: 1 on phones, up to 4 on wide screens. */
function useColumns() {
  return useSyncExternalStore(
    subscribeColumns,
    () => COLUMN_QUERIES.find(([q]) => window.matchMedia(q).matches)?.[1] ?? 1,
    () => 3,
  );
}

export default function FeedView({ chunks, selectedId, sidebarOpen, onMenu, onRetag, onToast, onItems }: Props) {
  const columns = useColumns();
  const groups = useMemo(() => groupByTag(chunks), [chunks]);
  const groupTags = useMemo(() => new Set(groups.flatMap((g) => (g.tag ? [g.tag] : []))), [groups]);
  const byId = useMemo(() => new Map(chunks.map((c) => [c.id, c])), [chunks]);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  // What the dragged card is over: "g:<tag>", "loose", or "c:<chunk id>".
  const [over, setOver] = useState<string | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);

  const fold = (key: string) =>
    setFolded((f) => {
      const n = new Set(f);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const dragged = dragId ? byId.get(dragId) : undefined;
  /** The group a chunk currently sits in, or null when it is loose. */
  const groupOf = (c: Chunk) => (c.tags[0] && groupTags.has(c.tags[0]) ? c.tags[0] : null);

  const endDrag = () => {
    setDragId(null);
    setOver(null);
  };

  /** Marks a drop target as active while a card is held over it. */
  const target = (key: string, allowed: boolean) => (e: React.DragEvent) => {
    if (!dragged || !allowed) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (over !== key) setOver(key);
  };

  const joinGroup = (c: Chunk, tag: string) => {
    onRetag(c.id, withFront(c.tags, tag));
    onToast(`Moved to #${tag}`);
  };

  const leaveGroup = (c: Chunk) => {
    const from = groupOf(c);
    if (!from) return;
    onRetag(c.id, leaveGroupTags(c, groupTags));
    onToast(`Took it out of #${from}`);
  };

  const makeGroup = (n: Naming) => {
    const tag = cleanTag(n.value);
    const a = byId.get(n.a);
    const b = byId.get(n.b);
    setNaming(null);
    if (!tag || !a || !b) return;
    onRetag(a.id, withFront(a.tags, tag));
    onRetag(b.id, withFront(b.tags, tag));
    onToast(`Grouped as #${tag}`);
  };

  const showLooseZone = !!dragged && groupOf(dragged) !== null && !groups.some((g) => g.tag === null);

  // The sidebar floats over the page, so the empty message is centred on the whole page.
  if (chunks.length === 0) {
    return (
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <p className="text-sm text-ink-400">Nothing matches.</p>
      </div>
    );
  }
  return (
    <div
      onDragOver={(e) => {
        if (dragged && over !== null) setOver(null);
        if (dragged) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        endDrag();
      }}
      className={`scroll-thin absolute inset-0 overflow-y-auto pb-40 pr-6 pt-6 transition-[padding] duration-300 max-md:px-3! max-md:pt-[calc(var(--bar-h,170px)+4px)]! ${sidebarOpen ? "pl-[300px] max-lg:pl-6 max-lg:pt-[480px]" : "pl-6 pt-24"}`}
    >
      <div className="space-y-5">
        <AnimatePresence initial={false}>
          {groups.map((g) => {
            // Cards with no group sit loose under the groups, with no header to fold them away.
            const open = !g.tag || !folded.has(g.key);
            const columnOf = placeInColumns(g.chunks, columns);
            const zone = g.tag ? `g:${g.tag}` : "loose";
            // A tagged group takes cards from anywhere else; the loose group takes cards out of a group.
            const accepts = !!dragged && (g.tag ? groupOf(dragged) !== g.tag : groupOf(dragged) !== null);
            const hot = over === zone;
            return (
              <motion.section
                key={g.key || "loose"}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0, scale: hot ? 1.008 : 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ type: "spring", stiffness: 260, damping: 28 }}
                onDragOver={target(zone, accepts)}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragged && accepts) {
                    if (g.tag) joinGroup(dragged, g.tag);
                    else leaveGroup(dragged);
                  }
                  endDrag();
                }}
                className={`transition-[box-shadow,border-color] duration-200 ${g.tag ? "rounded-3xl border p-3 pt-1 shadow-lg shadow-black/10 max-md:p-2 max-md:pt-0" : "rounded-3xl border border-transparent px-0"} ${
                  hot ? "ring-2 ring-white/25" : accepts ? "ring-1 ring-white/10" : ""
                }`}
                style={
                  g.tag
                    ? {
                        borderColor: tagColor(g.tag, hot ? 0.6 : 0.25),
                        background: `linear-gradient(180deg, ${tagColor(g.tag, hot ? 0.14 : 0.07)}, ${tagColor(g.tag, 0.02)})`,
                      }
                    : hot
                      ? { borderColor: "rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.03)" }
                      : undefined
                }
              >
                {g.tag ? (
                  <button
                    onClick={() => fold(g.key)}
                    aria-expanded={open}
                    className="flex w-full items-center gap-2 px-1.5 py-2.5 text-left max-md:min-h-11"
                  >
                    <span className="size-2 rounded-full" style={{ background: tagColor(g.tag), boxShadow: `0 0 10px ${tagColor(g.tag, 0.7)}` }} />
                    <span className="text-sm font-semibold" style={{ color: tagColor(g.tag) }}>
                      #{g.tag}
                    </span>
                    <span className="text-xs text-ink-400">{g.chunks.length}</span>
                    {hot && dragged && (
                      <span className="text-xs text-ink-300">Drop to move into #{g.tag}</span>
                    )}
                    <ChevronDown className={`ml-auto size-4 text-ink-400 transition-transform duration-300 ${open ? "" : "-rotate-90"}`} />
                  </button>
                ) : (
                  hot && dragged && <p className="px-3 pb-2 text-xs text-ink-300">Drop to take it out of its group</p>
                )}
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      key="cards"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      {/* Cards go across the columns in order, each into the shortest column, so
                          they read left to right in rows while the columns stay even. */}
                      <div className="flex items-start gap-4">
                        {Array.from({ length: columns }, (_, col) => (
                          <div key={col} className="flex min-w-0 flex-1 flex-col">
                            <AnimatePresence initial={false}>
                              {g.chunks.map((c, i) => {
                                if (columnOf.get(c.id) !== col) return null;
                                // Dropping onto a loose card starts a new group with it.
                                const pairable = !g.tag && !!dragged && dragged.id !== c.id;
                                return (
                                  <div
                                    key={c.id}
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.effectAllowed = "move";
                                      e.dataTransfer.setData("text/plain", c.title ?? c.raw);
                                      setDragId(c.id);
                                    }}
                                    onDragEnd={endDrag}
                                    onDragOver={pairable ? target(`c:${c.id}`, true) : undefined}
                                    onDrop={
                                      pairable
                                        ? (e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            if (dragged) {
                                              setNaming({ a: dragged.id, b: c.id, x: e.clientX, y: e.clientY, value: suggestTag(dragged, c) });
                                            }
                                            endDrag();
                                          }
                                        : undefined
                                    }
                                    className={`mb-4 rounded-2xl max-md:mb-2.5 transition duration-200 ${dragId === c.id ? "opacity-40" : ""} ${
                                      over === `c:${c.id}` ? "scale-[1.02] ring-2 ring-white/40" : ""
                                    }`}
                                  >
                                    <Card
                                      chunk={c}
                                      index={i}
                                      selected={c.id === selectedId}
                                      onMenu={(e) => onMenu(e, { type: "chunk", id: c.id })}
                                      onToggleItem={(i) => onItems(c.id, c.items.map((it, j) => (j === i ? { ...it, done: !it.done } : it)))}
                                    />
                                  </div>
                                );
                              })}
                            </AnimatePresence>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.section>
            );
          })}
        </AnimatePresence>

        <AnimatePresence>
          {showLooseZone && (
            <motion.div
              key="loose-zone"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              onDragOver={target("loose", true)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragged) leaveGroup(dragged);
                endDrag();
              }}
              className={`grid h-24 place-items-center rounded-3xl border-2 border-dashed text-sm transition-colors ${
                over === "loose" ? "border-white/40 bg-white/[0.04] text-ink-200" : "border-white/15 text-ink-400"
              }`}
            >
              Drop here to take it out of its group
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>{naming && <NameGroup naming={naming} onChange={setNaming} onDone={makeGroup} />}</AnimatePresence>
    </div>
  );
}

/** A small popover at the drop point that names the new group. */
function NameGroup({ naming, onChange, onDone }: { naming: Naming; onChange: (n: Naming | null) => void; onDone: (n: Naming) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const left = Math.min(Math.max(naming.x - 140, 12), window.innerWidth - 292);
  const top = Math.min(naming.y + 12, window.innerHeight - 150);
  const tag = cleanTag(naming.value);
  return (
    <>
      <div className="fixed inset-0 z-40" onMouseDown={() => onChange(null)} />
      <motion.form
        initial={{ opacity: 0, scale: 0.95, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        onSubmit={(e) => {
          e.preventDefault();
          onDone(naming);
        }}
        className="glass fixed z-50 w-[280px] rounded-2xl border border-white/10 !bg-ink-850/[0.97] p-3 shadow-2xl shadow-black/50"
        style={{ left, top }}
      >
        <div className="mb-2 text-xs font-medium text-ink-300">Name the new group</div>
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-ink-900/70 px-2.5 focus-within:border-white/25">
          <span style={{ color: tag ? tagColor(tag) : undefined }} className="text-sm text-ink-400">
            #
          </span>
          <input
            ref={input}
            value={naming.value}
            onChange={(e) => onChange({ ...naming, value: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && onChange(null)}
            placeholder="e.g. trip-planning"
            aria-label="Group name"
            className="h-9 w-full bg-transparent text-sm text-ink-100 outline-none placeholder:text-ink-600"
          />
        </div>
        <div className="mt-2.5 flex justify-end gap-2">
          <button type="button" onClick={() => onChange(null)} className="rounded-lg px-3 py-1.5 text-xs text-ink-300 hover:bg-white/5">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!tag}
            className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-medium text-ink-950 transition hover:bg-white disabled:opacity-40"
          >
            Group
          </button>
        </div>
      </motion.form>
    </>
  );
}

function Card({
  chunk,
  index,
  selected,
  onMenu,
  onToggleItem,
}: {
  chunk: Chunk;
  index: number;
  selected: boolean;
  /** Opens the card's actions: from a click, a key press or its ⋯ button. */
  onMenu: OpenMenuEvent;
  onToggleItem: (index: number) => void;
}) {
  const meta = kindMeta(chunk.kind);
  const processing = chunk.status === "processing";
  return (
    <motion.div
      layout
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onMenu({ clientX: 0, clientY: 0, preventDefault: () => {}, type: "click", currentTarget: e.currentTarget });
        }
      }}
      initial={{ opacity: 0, y: 20, scale: 0.97 }}
      animate={{ opacity: chunk.done ? 0.6 : 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(index, 12) * 0.025 }}
      whileHover={{ y: -2 }}
      onClick={onMenu}
      className={`group relative block w-full cursor-pointer overflow-hidden rounded-2xl border bg-ink-850/80 text-left shadow-lg shadow-black/20 transition-colors ${
        selected ? "border-white/30" : "border-white/[0.06] hover:border-white/15"
      }`}
    >
      {chunk.link_image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={chunk.link_image} alt="" className="aspect-[1.9] w-full object-cover opacity-90 transition duration-500 group-hover:scale-[1.02] group-hover:opacity-100" />
      )}
      <div className="p-4">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-wider" style={{ color: meta.color }}>
          {processing ? <Loader2 className="size-3 animate-spin" /> : <meta.icon className="size-3" />}
          {processing ? <span className="shimmer-text normal-case tracking-normal">sorting…</span> : meta.label}
          <span className="ml-auto normal-case tracking-normal text-ink-600">{relativeTime(chunk.created_at)}</span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onMenu(e);
            }}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label={`Actions for ${chunk.title ?? chunk.raw}`}
            className="-my-2 -mr-2 grid size-8 place-items-center rounded-full text-ink-400 transition hover:bg-white/10 hover:text-ink-100 max-md:size-11 max-md:-my-3.5 max-md:-mr-3"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </div>
        <div className={`font-medium leading-snug text-ink-100 ${chunk.done ? "line-through decoration-ink-400" : ""}`}>{chunk.title ?? chunk.raw}</div>
        {chunk.items.length > 0 && (
          <ul className="mt-2 space-y-1">
            {chunk.items.slice(0, 6).map((it, i) => (
              <li key={i}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleItem(i);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  role="checkbox"
                  aria-checked={it.done}
                  className="flex w-full items-center gap-2 rounded-md py-0.5 text-left text-sm transition hover:bg-white/[0.04] max-md:min-h-9 max-md:text-[15px]"
                >
                  <span className={`grid size-3.5 shrink-0 place-items-center rounded border transition max-md:size-5 ${it.done ? "border-k-task bg-k-task text-ink-950" : "border-ink-600"}`}>
                    {it.done && <Check className="size-2.5 max-md:size-3.5" strokeWidth={3} />}
                  </span>
                  <span className={it.done ? "text-ink-400 line-through" : "text-ink-200"}>{it.text}</span>
                </button>
              </li>
            ))}
            {chunk.items.length > 6 && <li className="text-xs text-ink-400">+{chunk.items.length - 6} more</li>}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {chunk.due_at && (
            <span className="rounded-full bg-k-reminder/10 px-2 py-0.5 text-xs text-k-reminder" title={formatWhen(chunk.due_at)}>
              ⏰ {relativeTime(chunk.due_at)}
              {chunk.repeat && <span title={`Repeats ${chunk.repeat}`}> ↻</span>}
            </span>
          )}
          {chunk.url && <span className="rounded-full bg-k-link/10 px-2 py-0.5 text-xs text-k-link">{domainOf(chunk.url)}</span>}
          {chunk.tags.map((t) => (
            <span key={t} className="text-xs" style={{ color: tagColor(t, 0.85) }}>
              #{t}
            </span>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
