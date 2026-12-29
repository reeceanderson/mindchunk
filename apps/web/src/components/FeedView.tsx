"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CornerDownRight, FolderInput, FolderMinus, Layers, Loader2, MoreHorizontal } from "lucide-react";
import DropChoice from "./DropChoice";
import { MiniCards, progressOf, subtasksOf } from "./Subtasks";
import LinkPreview, { CardPictures } from "./LinkPreview";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";

type OpenMenuEvent = (e: Parameters<OpenMenu>[0]) => void;
import { formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";
import { cleanTag, groupByTag, leaveGroupTags, suggestTag, withFront } from "./groups";

type Props = {
  chunks: Chunk[];
  /** Every capture, done ones too: a card lists its subtasks from these. */
  all: Chunk[];
  /** Makes a card a subtask of another (or, with null, takes it out). */
  onSubtask: (id: string, parentId: string | null) => void;
  /** Ticks a subtask off (or back on). */
  onDone: (id: string, done: boolean) => void;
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
/** A card dropped on another card, waiting for you to say what that means. */
type Dropped = { a: string; b: string; x: number; y: number };

/** The chip for cards that are in no group. */
const LOOSE = "\u0000loose";
type FocusMode = "dim" | "hide";

/**
 * Everything as cards in one grid, newest first and kept together by group, each card
 * showing its group's colour. The groups run across the top as a scrollable row of chips:
 * pick one to bring its cards to the front, with the rest greyed out below it (or hidden).
 * Cards can be dragged onto a chip to move them into that group, onto "No group" to take
 * them out, or onto another card (subtask, or a new group with both).
 */
export default function FeedView({ chunks, all, onSubtask, onDone, selectedId, sidebarOpen, onMenu, onRetag, onToast, onItems }: Props) {
  // A subtask shows inside its parent's card, not as a card of its own (unless its parent is hidden).
  const top = useMemo(() => {
    const shown = new Set(chunks.map((c) => c.id));
    return chunks.filter((c) => !c.parent_id || !shown.has(c.parent_id));
  }, [chunks]);
  const groups = useMemo(() => groupByTag(top), [top]);
  const [dropped, setDropped] = useState<Dropped | null>(null);
  const groupTags = useMemo(() => new Set(groups.flatMap((g) => (g.tag ? [g.tag] : []))), [groups]);
  const byId = useMemo(() => new Map(chunks.map((c) => [c.id, c])), [chunks]);
  const [focus, setFocus] = useState<string | null>(null);
  const [mode, setMode] = useState<FocusMode>(() => (typeof window !== "undefined" && localStorage.getItem("mc_feed_focus") === "hide" ? "hide" : "dim"));
  const pickMode = (m: FocusMode) => {
    setMode(m);
    localStorage.setItem("mc_feed_focus", m);
  };
  const [dragId, setDragId] = useState<string | null>(null);
  // What the dragged card is over: "g:<tag>", "loose", or "c:<chunk id>".
  const [over, setOver] = useState<string | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);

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

  const hasLoose = groups.some((g) => g.tag === null);
  // A picked group that has since emptied out stops filtering.
  const active = focus && (focus === LOOSE ? hasLoose : groupTags.has(focus)) ? focus : null;
  const ordered = groups.flatMap((g) => g.chunks.map((c) => ({ c, tag: g.tag })));
  const inFocus = (x: { tag: string | null }) => !active || (active === LOOSE ? x.tag === null : x.tag === active);
  const front = ordered.filter(inFocus);
  const rest = active && mode === "dim" ? ordered.filter((x) => !inFocus(x)) : [];
  const activeName = active === LOOSE ? "no group" : `#${active}`;

  // The sidebar floats over the page, so the empty message is centred on the whole page.
  if (chunks.length === 0) {
    return (
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <p className="text-sm text-ink-400">Nothing matches.</p>
      </div>
    );
  }
  const card = ({ c, tag }: { c: Chunk; tag: string | null }, i: number, dim: boolean) => {
    // Dropping onto another card asks: make it a subtask, or group them.
    const pairable = !!dragged && dragged.id !== c.id && c.parent_id !== dragged.id;
    return (
      <motion.div
        key={c.id}
        layout="position"
        transition={{ type: "spring", stiffness: 300, damping: 32 }}
        draggable
        onDragStart={(e) => {
          const ev = e as unknown as React.DragEvent;
          ev.dataTransfer.effectAllowed = "move";
          ev.dataTransfer.setData("text/plain", c.title ?? c.raw);
          setDragId(c.id);
        }}
        onDragEnd={endDrag}
        onDragOver={pairable ? target(`c:${c.id}`, true) : undefined}
        onDrop={
          pairable
            ? (e: React.DragEvent) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragged) setDropped({ a: dragged.id, b: c.id, x: e.clientX, y: e.clientY });
                endDrag();
              }
            : undefined
        }
        className={`h-full rounded-2xl transition-[opacity,filter,transform] duration-300 ${dragId === c.id ? "opacity-40" : dim ? "opacity-35 grayscale hover:opacity-80 hover:grayscale-0" : ""} ${
          over === `c:${c.id}` ? "scale-[1.02] ring-2 ring-white/40" : ""
        }`}
      >
        <Card
          chunk={c}
          index={i}
          group={tag}
          selected={c.id === selectedId}
          subtasks={subtasksOf(all, c.id)}
          onMenu={(e) => onMenu(e, { type: "chunk", id: c.id })}
          onOpen={(id, e) => onMenu(e, { type: "chunk", id })}
          onDone={onDone}
          onToggleItem={(i) => onItems(c.id, c.items.map((it, j) => (j === i ? { ...it, done: !it.done } : it)))}
        />
      </motion.div>
    );
  };

  // The chip row sits where the feed starts; the cards scroll underneath it.
  const left = sidebarOpen ? "pl-[300px] max-lg:pl-6" : "pl-6";
  const chipTop = sidebarOpen ? "pt-6 max-lg:pt-[480px]" : "pt-24";
  const cardTop = sidebarOpen ? "pt-[84px] max-lg:pt-[538px]" : "pt-[154px]";
  const chip = "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition max-md:min-h-10";

  return (
    <div className="absolute inset-0">
      <div
        onDragOver={(e) => {
          if (dragged && over !== null) setOver(null);
          if (dragged) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          endDrag();
        }}
        className={`scroll-thin absolute inset-0 overflow-y-auto pb-40 pr-6 transition-[padding] duration-300 max-md:px-3! max-md:pt-[calc(var(--bar-h,170px)+60px)]! ${left} ${cardTop}`}
      >
        <motion.div layout className="grid grid-cols-1 gap-4 max-md:gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          <AnimatePresence initial={false} mode="popLayout">
            {front.map((x, i) => card(x, i, false))}
            {rest.length > 0 && (
              <motion.div
                key="others"
                layout="position"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="col-span-full flex items-center gap-3 pt-4 text-xs text-ink-400"
              >
                <span className="h-px flex-1 bg-white/10" />
                Not in {activeName}
                <span className="h-px flex-1 bg-white/10" />
              </motion.div>
            )}
            {rest.map((x, i) => card(x, front.length + i, true))}
          </AnimatePresence>
        </motion.div>
        {active && mode === "hide" && (
          <p className="mt-6 text-center text-xs text-ink-600">
            {ordered.length - front.length} other card{ordered.length - front.length === 1 ? "" : "s"} hidden ·{" "}
            <button onClick={() => setFocus(null)} className="text-ink-400 underline-offset-2 hover:text-ink-100 hover:underline">
              show all
            </button>
          </p>
        )}
      </div>

      {/* Groups across the top: fades out the cards scrolling under it. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-ink-950 from-70% to-transparent pb-4 pr-6 transition-[padding] duration-300 max-md:px-3! max-md:pt-[calc(var(--bar-h,170px)+4px)]! ${left} ${chipTop}`}
      >
        <div className="pointer-events-auto flex items-center gap-2">
          <div role="tablist" aria-label="Groups" className="scroll-none -my-1 flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
            <button
              role="tab"
              aria-selected={!active}
              onClick={() => setFocus(null)}
              className={`${chip} ${!active ? "border-white/30 bg-white/10 text-ink-100" : "border-white/10 text-ink-300 hover:border-white/20 hover:text-ink-100"}`}
            >
              All <span className="text-xs text-ink-400">{ordered.length}</span>
            </button>
            {groups.map((g) => {
              const tag = g.tag;
              const key = tag ?? LOOSE;
              const on = active === key;
              const zone = tag ? `g:${tag}` : "loose";
              const accepts = !!dragged && (tag ? groupOf(dragged) !== tag : groupOf(dragged) !== null);
              const hot = over === zone;
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFocus(on ? null : key)}
                  onDragOver={target(zone, accepts)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragged && accepts) {
                      if (tag) joinGroup(dragged, tag);
                      else leaveGroup(dragged);
                    }
                    endDrag();
                  }}
                  className={`${chip} ${hot ? "scale-105" : accepts ? "ring-1 ring-white/20" : ""}`}
                  style={
                    tag
                      ? {
                          color: tagColor(tag, on || hot ? 1 : 0.85),
                          borderColor: tagColor(tag, on || hot ? 0.7 : 0.25),
                          background: tagColor(tag, on || hot ? 0.2 : 0.06),
                        }
                      : {
                          color: on ? "#e6e8ef" : "#9aa0b3",
                          borderColor: on || hot ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.1)",
                          background: on || hot ? "rgba(255,255,255,0.1)" : "transparent",
                        }
                  }
                >
                  {tag ? (
                    <>
                      <span className="size-1.5 rounded-full" style={{ background: tagColor(tag), boxShadow: `0 0 8px ${tagColor(tag, 0.7)}` }} />#{tag}
                    </>
                  ) : (
                    "No group"
                  )}
                  <span className="text-xs opacity-70">{g.chunks.length}</span>
                </button>
              );
            })}
            {/* While a grouped card is held: somewhere to drop it to take it out of its group. */}
            {dragged && groupOf(dragged) !== null && !hasLoose && (
              <button
                onDragOver={target("loose", true)}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragged) leaveGroup(dragged);
                  endDrag();
                }}
                className={`${chip} border-dashed ${over === "loose" ? "border-white/40 bg-white/10 text-ink-100" : "border-white/20 text-ink-300"}`}
              >
                <FolderMinus className="size-3.5" /> No group
              </button>
            )}
          </div>
          {/* What happens to the other cards when a group is picked. */}
          <div role="radiogroup" aria-label="Other cards" className={`flex shrink-0 rounded-full border border-white/10 p-0.5 text-xs ${active ? "" : "max-md:hidden"}`}>
            {(["dim", "hide"] as const).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                onClick={() => pickMode(m)}
                title={m === "dim" ? "Grey out the other cards and move them below" : "Hide the other cards"}
                className={`rounded-full px-2.5 py-1 transition max-md:py-2 ${mode === m ? "bg-white/10 text-ink-100" : "text-ink-400 hover:text-ink-100"}`}
              >
                {m === "dim" ? "Dim" : "Hide"}
                <span className="max-md:hidden"> others</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <AnimatePresence>{naming && <NameGroup naming={naming} onChange={setNaming} onDone={makeGroup} />}</AnimatePresence>
      <AnimatePresence>
        {dropped &&
          (() => {
            const a = byId.get(dropped.a);
            const b = byId.get(dropped.b);
            if (!a || !b) return null;
            const bGroup = groupOf(b);
            const name = (c: Chunk) => `“${(c.title ?? c.raw).slice(0, 40)}”`;
            const close = () => setDropped(null);
            return (
              <DropChoice
                key="drop"
                x={dropped.x}
                y={dropped.y}
                title={`${(a.title ?? a.raw).slice(0, 40)} →`}
                onDismiss={close}
                options={[
                  {
                    label: `Subtask of ${name(b)}`,
                    icon: CornerDownRight,
                    onPick: () => {
                      close();
                      onSubtask(a.id, b.id);
                      onToast(`Subtask of ${name(b)}`);
                    },
                  },
                  bGroup
                    ? groupOf(a) !== bGroup && {
                        label: `Move it to #${bGroup}`,
                        icon: FolderInput,
                        onPick: () => {
                          close();
                          joinGroup(a, bGroup);
                        },
                      }
                    : {
                        label: "Start a group with both",
                        icon: Layers,
                        onPick: () => {
                          close();
                          setNaming({ a: a.id, b: b.id, x: dropped.x, y: dropped.y, value: suggestTag(a, b) });
                        },
                      },
                ].filter((o): o is Exclude<typeof o, false> => Boolean(o))}
              />
            );
          })()}
      </AnimatePresence>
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

/** The most a card's content grows to fill a row made tall by its neighbour. */
const MAX_FILL = 1.5;
/** …and how much more its title can grow on top of that when there is still room. */
const MAX_TITLE = 1.6;

type Fillable = { card: HTMLElement; inner: HTMLElement; on: boolean };
/** Every card in the feed, so all of them are re-fitted together from their normal size. */
const fillables = new Set<Fillable>();
let refitQueued = false;
let watcher: ResizeObserver | null = null;

/** Fits one growing card into the height its row has. Expects every card back at normal size. */
function fitOne({ card, inner }: Fillable) {
  // Measure the content at its own height, not stretched to the card's.
  inner.style.flex = "none";
  const room = card.offsetHeight;
  const search = (max: number, set: (x: number) => void) => {
    const fits = (x: number) => (set(x), inner.offsetHeight <= room);
    let lo = 1;
    let hi = max;
    if (fits(hi)) lo = hi;
    else
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
    lo = Math.floor(lo * 100) / 100;
    set(lo);
    return lo;
  };
  // Already about as tall as the row (or alone in it): nothing to fill.
  if (inner.offsetHeight < room - 24) {
    const z = search(MAX_FILL, (x) => (inner.style.zoom = String(x)));
    // Still room at full zoom: the title grows more.
    if (z === MAX_FILL && inner.offsetHeight < room - 24) search(MAX_TITLE, (x) => inner.style.setProperty("--title", String(x)));
  }
  inner.style.flex = "";
}

/**
 * Puts every card back to its normal size first, so the rows take the height their real
 * content needs, then grows the cards that may grow into what's left. Starting from normal
 * size each time is what keeps a grown card from holding its row taller than it has to be.
 */
function refitAll() {
  if (refitQueued) return;
  refitQueued = true;
  requestAnimationFrame(() => {
    refitQueued = false;
    for (const f of fillables) {
      f.inner.style.zoom = "";
      f.inner.style.removeProperty("--title");
    }
    for (const f of fillables) if (f.on && f.card.isConnected) fitOne(f);
  });
}

/**
 * Grows a card's content (text and all) to use the empty space left when a taller
 * neighbour stretches the row. Only cards with nothing but a title (and tags or a time)
 * grow: one with pictures, a link, a checklist or subtasks keeps its normal size.
 */
function useFill(key: unknown, on: boolean) {
  const card = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = card.current;
    const inner = content.current;
    if (!el || !inner) return;
    const f: Fillable = { card: el, inner, on };
    fillables.add(f);
    watcher ??= new ResizeObserver(refitAll);
    // The parts of a card keep their own height (only the card is stretched), so these
    // change only when its content really does: a picture loading, an edit, a new width.
    const parts = [...inner.children];
    for (const p of parts) watcher.observe(p);
    refitAll();
    return () => {
      fillables.delete(f);
      for (const p of parts) watcher?.unobserve(p);
      inner.style.zoom = "";
      inner.style.removeProperty("--title");
      refitAll();
    };
  }, [key, on]);
  return [card, content] as const;
}

function Card({
  chunk,
  index,
  group,
  selected,
  subtasks,
  onMenu,
  onOpen,
  onDone,
  onToggleItem,
}: {
  chunk: Chunk;
  index: number;
  /** The group it sits in, shown as a line of the group's colour along its top. */
  group: string | null;
  selected: boolean;
  subtasks: Chunk[];
  /** Opens a subtask's own card. */
  onOpen: (id: string, e: React.MouseEvent) => void;
  onDone: (id: string, done: boolean) => void;
  /** Opens the card's actions: from a click, a key press or its ⋯ button. */
  onMenu: OpenMenuEvent;
  onToggleItem: (index: number) => void;
}) {
  const meta = kindMeta(chunk.kind);
  const processing = chunk.status === "processing";
  const [cardRef, contentRef] = useFill(`${chunk.title}|${chunk.raw}|${chunk.url}|${chunk.due_at}|${chunk.items.length}|${chunk.images.length}|${subtasks.map((s) => s.id + s.done).join()}`, !chunk.images.length && !chunk.url && !chunk.items.length && !subtasks.length);
  return (
    <motion.div
      ref={cardRef}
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
      className={`group relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-2xl border bg-ink-850/80 text-left shadow-lg shadow-black/20 transition-colors ${
        selected ? "border-white/30" : "border-white/[0.06] hover:border-white/15"
      }`}
    >
      {group && <div aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${tagColor(group, 0.9)}, ${tagColor(group, 0.25)})` }} />}
      <div ref={contentRef} className="flex flex-1 flex-col p-4">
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
        <div style={{ fontSize: "calc(var(--title, 1) * 1rem)" }} className={`font-medium leading-snug text-ink-100 [overflow-wrap:anywhere] ${chunk.done ? "line-through decoration-ink-400" : ""}`}>{chunk.title ?? chunk.raw}</div>
        {chunk.images.length > 0 && (
          <div className="mt-2.5">
            <CardPictures images={chunk.images} />
          </div>
        )}
        {chunk.url && (
          <div className="mt-2.5">
            <LinkPreview chunk={chunk} size="sm" />
          </div>
        )}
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
        {subtasks.length > 0 && (
          <div className="mt-2.5">
            <MiniCards subtasks={subtasks} onToggle={onDone} onOpen={onOpen} onMore={(e) => onMenu(e)} />
          </div>
        )}
        {(chunk.due_at || chunk.tags.length > 0 || subtasks.length > 0) && (
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
            {chunk.due_at && (
              <span className="rounded-full bg-k-reminder/10 px-2 py-0.5 text-xs text-k-reminder" title={formatWhen(chunk.due_at)}>
                ⏰ {relativeTime(chunk.due_at)}
                {chunk.repeat && <span title={`Repeats ${chunk.repeat}`}> ↻</span>}
              </span>
            )}
            {subtasks.length > 0 && (
              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-xs text-ink-300" title="Subtasks done">
                {progressOf(subtasks).done}/{subtasks.length}
              </span>
            )}
            {chunk.tags.map((t) => (
              <span key={t} className="text-xs" style={{ color: tagColor(t, 0.85) }}>
                #{t}
              </span>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
