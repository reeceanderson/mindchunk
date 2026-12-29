"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useTransform, type MotionValue } from "motion/react";
import { Check, CornerDownRight, FolderInput, FolderMinus, Layers, Loader2, MoreHorizontal } from "lucide-react";
import DropChoice from "./DropChoice";
import { MiniCards, progressOf, subtasksOf } from "./Subtasks";
import LinkPreview, { CardPictures } from "./LinkPreview";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";
import { BorderBeam, TextShimmer, useRubberBand } from "./fx";
import { BAR_SHORT, BAR_TALL, BAR_TOP } from "./TopBar";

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
  /** The card whose actions are open: it stays in focus while the rest step back. */
  menuId: string | null;
  /** Where the feed's scroll position is published (the top bar shrinks with it). */
  scrollY: MotionValue<number>;
  /** Saves the order you dragged a group's cards into. */
  onReorder: (ids: string[]) => void;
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

/** Where a held card is: over a group chip, resting on another card (to nest or pair), or just between cards. */
type Over = { chip: string } | { card: string } | null;
type Drag = {
  id: string;
  /** Pointer position and where on the card it grabbed. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  w: number;
  h: number;
  over: Over;
};

/** Your order first (cards you've ranked), new unranked ones on top, newest first. */
function byRank(a: Chunk, b: Chunk) {
  if (a.rank == null && b.rank == null) return b.created_at.localeCompare(a.created_at);
  if (a.rank == null) return -1;
  if (b.rank == null) return 1;
  return a.rank - b.rank;
}

/** How many columns the grid has at this width (matches its Tailwind classes). */
function columns() {
  if (typeof window === "undefined") return 3;
  const w = window.innerWidth;
  return w >= 1536 ? 4 : w >= 1280 ? 3 : w >= 640 ? 2 : 1;
}

/**
 * Everything as glass cards in one grid, kept together by group, each card showing its
 * group's colour. The groups run across the top as a scrollable row of chips: pick one
 * to bring its cards to the front, with the rest greyed out below it.
 *
 * Cards reveal with a mask wipe as they scroll into view (staggered across each row),
 * reflow smoothly when a filter changes, and the list stretches and springs back past
 * either end. Pick a card up (drag it; on a phone, press and hold first) and it lifts:
 * move it between cards to reorder them by importance, rest it on another card to make
 * it a subtask or start a group, or drop it on a chip to move it into that group.
 */
export default function FeedView({ chunks, all, onSubtask, onDone, selectedId, menuId, scrollY, onReorder, onMenu, onRetag, onToast, onItems }: Props) {
  // A subtask shows inside its parent's card, not as a card of its own (unless its parent is hidden).
  const top = useMemo(() => {
    const shown = new Set(chunks.map((c) => c.id));
    return chunks.filter((c) => !c.parent_id || !shown.has(c.parent_id));
  }, [chunks]);
  const groups = useMemo(() => groupByTag(top).map((g) => ({ ...g, chunks: [...g.chunks].sort(byRank) })), [top]);
  const [dropped, setDropped] = useState<Dropped | null>(null);
  const groupTags = useMemo(() => new Set(groups.flatMap((g) => (g.tag ? [g.tag] : []))), [groups]);
  const byId = useMemo(() => new Map(chunks.map((c) => [c.id, c])), [chunks]);
  const [focus, setFocus] = useState<string | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // The order while a card is being dragged between others: shown live, saved on drop.
  const [preview, setPreview] = useState<string[] | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const chipRow = useRef<HTMLDivElement>(null);
  const band = useRubberBand(scroller, "y", chunks.length > 0);
  const chipBand = useRubberBand(chipRow, "x", chunks.length > 0);
  // The chip row rides just under the top bar as it shrinks.
  const chipTop = useTransform(scrollY, [0, 80], [BAR_TOP + BAR_TALL + 10, BAR_TOP + BAR_SHORT + 10], { clamp: true });
  const chipTopPx = useTransform(chipTop, (v) => `${v}px`);
  // The fade under the chips moves up with them.
  const maskTop = useTransform(chipTop, (v) => `${v + 28}px`);
  useEffect(() => () => scrollY.set(0), [scrollY]);

  /** The group a chunk currently sits in, or null when it is loose. */
  const groupOf = (c: Chunk) => (c.tags[0] && groupTags.has(c.tags[0]) ? c.tags[0] : null);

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
  const ordered = useMemo(() => groups.flatMap((g) => g.chunks.map((c) => ({ c, tag: g.tag }))), [groups]);
  const shownOrder = useMemo(() => {
    if (!preview) return ordered;
    const at = new Map(ordered.map((x) => [x.c.id, x]));
    return preview.flatMap((id) => (at.has(id) ? [at.get(id)!] : []));
  }, [ordered, preview]);
  const inFocus = (x: { tag: string | null }) => !active || (active === LOOSE ? x.tag === null : x.tag === active);
  const front = shownOrder.filter(inFocus);
  const rest = active ? shownOrder.filter((x) => !inFocus(x)) : [];
  const activeName = active === LOOSE ? "no group" : `#${active}`;

  // ------------------------------------------------------------------------------------
  // Drag lift. Pointer events (not the browser's drag and drop) so the card can lift and
  // follow the pointer, the others can slide out of its way, and touch works too.
  // ------------------------------------------------------------------------------------
  const live = useRef<{ drag: Drag | null; preview: string[] | null; target: string | null; nestTimer: number; suppressClick: boolean; movedAt: number }>({
    movedAt: 0,
    drag: null,
    preview: null,
    target: null,
    nestTimer: 0,
    suppressClick: false,
  });

  const startPress = (e: React.PointerEvent, c: Chunk) => {
    if (e.button !== 0 || c.id.startsWith("temp-")) return;
    if ((e.target as HTMLElement).closest("button, a, input, textarea, [role=checkbox]")) return;
    const el = e.currentTarget as HTMLElement;
    const sx = e.clientX;
    const sy = e.clientY;
    const touch = e.pointerType !== "mouse";
    let started = false;
    let holdTimer = 0;

    const begin = (x: number, y: number) => {
      started = true;
      const r = el.getBoundingClientRect();
      const d: Drag = { id: c.id, x, y, dx: sx - r.left, dy: sy - r.top, w: r.width, h: r.height, over: null };
      live.current.drag = d;
      live.current.preview = ordered.map((o) => o.c.id);
      live.current.target = null;
      document.body.setAttribute("data-dragging", "1");
      setDrag(d);
      setPreview(live.current.preview);
      if (touch) navigator.vibrate?.(12);
    };

    const move = (ev: PointerEvent) => {
      if (!started) {
        const far = Math.hypot(ev.clientX - sx, ev.clientY - sy);
        if (touch) {
          // A touch that moves before the hold completes is a scroll, not a pick-up.
          if (far > 8) cleanup();
          return;
        }
        if (far > 6) begin(ev.clientX, ev.clientY);
        return;
      }
      ev.preventDefault();
      track(ev.clientX, ev.clientY, ev.timeStamp);
    };
    const blockScroll = (ev: TouchEvent) => {
      if (started && ev.cancelable) ev.preventDefault();
    };
    const up = (ev: PointerEvent) => {
      if (started) {
        live.current.suppressClick = true;
        finish(ev.clientX, ev.clientY);
      }
      cleanup();
    };
    const cleanup = () => {
      window.clearTimeout(holdTimer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("touchmove", blockScroll);
    };
    const cancel = () => {
      if (started) end();
      cleanup();
    };
    if (touch) holdTimer = window.setTimeout(() => begin(sx, sy), 320);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("touchmove", blockScroll, { passive: false });
  };

  /** Follows the pointer: what's under it decides what a drop would do. */
  const track = (x: number, y: number, t: number) => {
    const d = live.current.drag;
    if (!d) return;
    const under = document.elementFromPoint(x, y)?.closest("[data-chip], [data-card]") as HTMLElement | null;
    let over: Over = null;
    const chip = under?.dataset.chip;
    const card = under?.dataset.card;
    if (chip) {
      window.clearTimeout(live.current.nestTimer);
      live.current.nestTimer = 0;
      over = { chip };
    } else if (card && card !== d.id) {
      const target = byId.get(card);
      const r = under!.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      live.current.target = card;
      // A card's middle (its centre 40% across) is for resting on it, to nest or pair;
      // its sides are for slotting in before or after it. So the card you aim at doesn't
      // slide away before you reach it.
      const centre = Math.abs(x - cx) < r.width * 0.2;
      const middle = centre && target?.parent_id !== d.id;
      if (centre && !middle) {
        // A subtask of the dragged card: nothing to do here.
      } else if (middle) {
        const already = d.over && "card" in d.over && d.over.card === card;
        if (already) over = d.over;
        else if (!live.current.nestTimer) {
          live.current.nestTimer = window.setTimeout(() => {
            live.current.nestTimer = 0;
            const now = live.current.drag;
            if (!now) return;
            live.current.drag = { ...now, over: { card } };
            setDrag(live.current.drag);
          }, 420);
        }
      } else {
        window.clearTimeout(live.current.nestTimer);
        live.current.nestTimer = 0;
        // Between cards: slide it before or after this one.
        const list = (live.current.preview ?? []).filter((id) => id !== d.id);
        const at = list.indexOf(card);
        // A short pause after each move, while the cards slide, so they don't flap back and forth.
        if (at >= 0 && t - live.current.movedAt > 160) {
          list.splice(x < cx ? at : at + 1, 0, d.id);
          const prev = live.current.preview ?? [];
          if (list.some((id, i) => id !== prev[i])) {
            live.current.movedAt = t;
            live.current.preview = list;
            setPreview(list);
          }
        }
      }
    } else {
      window.clearTimeout(live.current.nestTimer);
      live.current.nestTimer = 0;
    }
    if (over === null && d.over && "card" in d.over && card === d.over.card) over = d.over;
    live.current.drag = { ...d, x, y, over };
    setDrag(live.current.drag);
    // Near the top or bottom edge: scroll so the card can travel the whole feed.
    const s = scroller.current;
    if (s) {
      const edge = 90;
      if (y < BAR_TOP + BAR_TALL + 60) s.scrollTop -= 14;
      else if (y > window.innerHeight - edge) s.scrollTop += 14;
    }
  };

  const end = () => {
    window.clearTimeout(live.current.nestTimer);
    live.current = { ...live.current, drag: null, preview: null, target: null, nestTimer: 0 };
    document.body.removeAttribute("data-dragging");
    setDrag(null);
    setPreview(null);
  };

  /** Lets go: into a group, onto a card, or into its new place in the order. */
  const finish = (x: number, y: number) => {
    const d = live.current.drag;
    const order = live.current.preview;
    const lastTarget = live.current.target;
    const c = d && byId.get(d.id);
    end();
    if (!d || !c) return;
    const over = d.over;
    if (over && "chip" in over) {
      const tag = over.chip === LOOSE ? null : over.chip;
      if (tag && groupOf(c) !== tag) joinGroup(c, tag);
      else if (!tag) leaveGroup(c);
      return;
    }
    if (over && "card" in over) {
      setDropped({ a: c.id, b: over.card, x, y });
      return;
    }
    if (!order) return;
    const before = ordered.map((o) => o.c.id);
    if (order.every((id, i) => id === before[i])) return;
    // Dropped among another group's cards: it joins that group, at that spot.
    const neighbour = lastTarget ? byId.get(lastTarget) : undefined;
    const from = groupOf(c);
    const to = neighbour ? groupOf(neighbour) : from;
    if (to !== from) {
      if (to) onRetag(c.id, withFront(c.tags, to));
      else onRetag(c.id, leaveGroupTags(c, groupTags));
      onToast(to ? `Moved to #${to}` : `Took it out of #${from}`);
    }
    const groupOfId = (id: string) => (id === c.id ? to : groupOf(byId.get(id)!));
    onReorder(order.filter((id) => byId.has(id) && groupOfId(id) === to));
  };

  // The card's own click (opening its actions) shouldn't also fire at the end of a drag.
  const swallowClick = (e: React.MouseEvent) => {
    if (live.current.suppressClick) {
      live.current.suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  // The card under the dragged one, highlighted while it would take a drop.
  const nestOn = drag?.over && "card" in drag.over ? drag.over.card : null;
  const chipOn = drag?.over && "chip" in drag.over ? drag.over.chip : null;
  const draggedChunk = drag ? byId.get(drag.id) : undefined;

  // The sidebar floats over the page, so the empty message is centred on the whole page.
  if (chunks.length === 0) {
    return (
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <p className="text-sm text-ink-400">Nothing matches.</p>
      </div>
    );
  }

  const cols = columns();
  const card = ({ c, tag }: { c: Chunk; tag: string | null }, i: number, dim: boolean) => {
    const lifted = drag?.id === c.id;
    // Staged focus: while a card's actions are open, it stays put and the rest step back.
    const staged = !!menuId && menuId !== c.id;
    return (
      <motion.div
        key={c.id}
        data-card={c.id}
        layout="position"
        transition={{ layout: { type: "spring", stiffness: 380, damping: 34 } }}
        // Mask reveal: each card wipes in from the top as it scrolls into view, staggered across its row.
        initial={{ opacity: 0, y: 28, clipPath: "inset(0% 0% 100% 0% round 20px)" }}
        whileInView={{
          opacity: 1,
          y: 0,
          clipPath: "inset(0% 0% 0% 0% round 20px)",
          transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: (i % cols) * 0.07 },
          transitionEnd: { clipPath: "none" },
        }}
        viewport={{ once: true, root: scroller, amount: 0.12 }}
        // Filter reflow: cards that drop out blur and shrink away while the rest close the gap.
        exit={{ opacity: 0, scale: 0.92, filter: "blur(8px)", transition: { duration: 0.25 } }}
        onPointerDown={(e) => startPress(e, c)}
        onClickCapture={swallowClick}
        className={`relative h-full select-none ${nestOn === c.id ? "z-10" : ""}`}
        style={{ touchAction: "pan-y" }}
      >
        <div
          className={`h-full rounded-[20px] transition-[opacity,filter,transform] duration-300 ${
            lifted
              ? "scale-[0.97] opacity-25 [filter:saturate(0)]"
              : nestOn === c.id
                ? "scale-[1.03] ring-2 ring-accent/70 ring-offset-2 ring-offset-transparent"
                : staged
                  ? "scale-[0.985] opacity-40 [filter:blur(1.5px)_saturate(0.6)]"
                  : dim
                    ? "opacity-35 grayscale hover:opacity-80 hover:grayscale-0"
                    : menuId === c.id
                      ? "scale-[1.015]"
                      : ""
          }`}
        >
          <Card
            chunk={c}
            index={i}
            group={tag}
            selected={c.id === selectedId || c.id === menuId}
            subtasks={subtasksOf(all, c.id)}
            onMenu={(e) => onMenu(e, { type: "chunk", id: c.id })}
            onOpen={(id, e) => onMenu(e, { type: "chunk", id })}
            onDone={onDone}
            onToggleItem={(i) => onItems(c.id, c.items.map((it, j) => (j === i ? { ...it, done: !it.done } : it)))}
          />
        </div>
      </motion.div>
    );
  };

  const chip = "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 h-9 text-sm transition backdrop-blur-xl max-md:h-10";

  return (
    <div className="absolute inset-0">
      <motion.div
        ref={scroller}
        onScroll={(e) => scrollY.set(e.currentTarget.scrollTop)}
        style={{ "--mask-top": maskTop } as unknown as React.CSSProperties}
        className="feed-mask scroll-thin absolute inset-0 overflow-y-auto overscroll-none px-4 pb-40 pt-[140px] max-md:px-3 max-md:pt-[calc(var(--bar-h,170px)+60px)]!"
      >
        <motion.div style={{ y: band }}>
          <div className="grid grid-cols-1 gap-4 max-md:gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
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
                  <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/15" />
                  Not in {activeName}
                  <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/15" />
                </motion.div>
              )}
              {rest.map((x, i) => card(x, front.length + i, true))}
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>

      {/* Groups across the top, just under the bar. */}
      <motion.div
        style={{ "--chip-top": chipTopPx } as unknown as React.CSSProperties}
        className="pointer-events-none absolute inset-x-0 top-[var(--chip-top)] z-20 px-4 max-md:top-[calc(var(--bar-h,170px)+var(--bar-shift,0px)+4px)]! max-md:px-3"
      >
        <div ref={chipRow} role="tablist" aria-label="Groups" className="scroll-none pointer-events-auto -my-2 flex gap-2 overflow-x-auto overscroll-x-none py-2">
          <motion.div style={{ x: chipBand }} className="flex gap-2">
            <button
              role="tab"
              aria-selected={!active}
              onClick={() => setFocus(null)}
              className={`${chip} ${!active ? "border-white/25 bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]" : "border-white/10 bg-ink-900/40 text-ink-300 hover:border-white/20 hover:text-ink-100"}`}
            >
              All <span className="text-xs text-ink-400">{ordered.length}</span>
            </button>
            {groups.map((g) => {
              const tag = g.tag;
              const key = tag ?? LOOSE;
              const on = active === key;
              const accepts = !!draggedChunk && (tag ? groupOf(draggedChunk) !== tag : groupOf(draggedChunk) !== null);
              const hot = chipOn === key && accepts;
              return (
                <motion.button
                  key={key}
                  data-chip={accepts ? key : undefined}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFocus(on ? null : key)}
                  animate={{ scale: hot ? 1.1 : 1, y: hot ? -2 : 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 26 }}
                  className={`${chip} ${accepts && !hot ? "ring-1 ring-white/25" : ""}`}
                  style={
                    tag
                      ? {
                          color: tagColor(tag, on || hot ? 1 : 0.9),
                          borderColor: tagColor(tag, on || hot ? 0.75 : 0.28),
                          background: `linear-gradient(180deg, ${tagColor(tag, on || hot ? 0.28 : 0.1)}, ${tagColor(tag, on || hot ? 0.14 : 0.04)})`,
                          boxShadow: on || hot ? `0 6px 20px -8px ${tagColor(tag, 0.8)}, inset 0 1px 0 rgba(255,255,255,0.15)` : undefined,
                        }
                      : {
                          color: on ? "#eceef7" : "#9aa1ba",
                          borderColor: on || hot ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.1)",
                          background: on || hot ? "rgba(255,255,255,0.12)" : "rgba(12,14,20,0.4)",
                        }
                  }
                >
                  {tag ? (
                    <>
                      <span className="size-1.5 rounded-full" style={{ background: tagColor(tag), boxShadow: `0 0 8px ${tagColor(tag, 0.8)}` }} />#{tag}
                    </>
                  ) : (
                    "No group"
                  )}
                  <span className="text-xs opacity-70">{g.chunks.length}</span>
                </motion.button>
              );
            })}
            {/* While a grouped card is held: somewhere to drop it to take it out of its group. */}
            {draggedChunk && groupOf(draggedChunk) !== null && !hasLoose && (
              <button
                data-chip={LOOSE}
                className={`${chip} border-dashed ${chipOn === LOOSE ? "border-white/40 bg-white/10 text-ink-100" : "border-white/20 bg-ink-900/40 text-ink-300"}`}
              >
                <FolderMinus className="size-3.5" /> No group
              </button>
            )}
          </motion.div>
        </div>
      </motion.div>

      {/* The lifted card, following the pointer above everything. */}
      {drag &&
        draggedChunk &&
        createPortal(
          <motion.div
            initial={{ scale: 1, rotate: 0 }}
            animate={{ scale: drag.over ? 0.9 : 1.05, rotate: drag.over ? 0 : -1.5 }}
            transition={{ type: "spring", stiffness: 420, damping: 26 }}
            className="pointer-events-none fixed left-0 top-0 z-[70] rounded-[20px] shadow-[0_40px_80px_-20px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.12)]"
            style={{ width: drag.w, height: drag.h, x: drag.x - drag.dx, y: drag.y - drag.dy, transformOrigin: `${drag.dx}px ${drag.dy}px` }}
          >
            <Card
              chunk={draggedChunk}
              index={0}
              group={groupOf(draggedChunk)}
              selected
              subtasks={subtasksOf(all, draggedChunk.id)}
              onMenu={() => {}}
              onOpen={() => {}}
              onDone={() => {}}
              onToggleItem={() => {}}
            />
          </motion.div>,
          document.body,
        )}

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
        className="glass-menu fixed z-50 w-[280px] rounded-2xl p-3"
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
      whileHover={{ y: -3 }}
      // Pressed feedback straight away, well inside the 400 ms people notice (Doherty threshold).
      whileTap={{ scale: 0.985 }}
      onClick={onMenu}
      className={`glass-card group relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-[20px] text-left ${selected ? "!border-white/30" : ""}`}
    >
      {/* Light catching the top edge of the glass. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      {processing && <BorderBeam size={90} duration={3} from={meta.color} to="#ffffff" />}
      {group && <div aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${tagColor(group, 0.9)}, ${tagColor(group, 0.25)})` }} />}
      <div ref={contentRef} className="flex flex-1 flex-col p-4">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-wider" style={{ color: meta.color }}>
          {processing ? <Loader2 className="size-3 animate-spin" /> : <meta.icon className="size-3" />}
          {processing ? <TextShimmer className="normal-case tracking-normal">sorting…</TextShimmer> : meta.label}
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
