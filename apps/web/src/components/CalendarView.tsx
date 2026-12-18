"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarX2, ChevronLeft, ChevronRight, Check, Inbox } from "lucide-react";
import type { Chunk, Schedule } from "./useChunks";
import { kindMeta } from "./kinds";
import type { OpenMenu } from "./ContextMenu";
import { useNow } from "./useNow";
import {
  addDays,
  atMinutes,
  dayKey,
  fmtDay,
  fmtMonth,
  fmtRange,
  fmtTime,
  minutesIntoDay,
  monthGrid,
  sameDay,
  snap,
  startOfDay,
  weekDays,
  weekdayShort,
} from "./calendarDates";

type Patch = { due_at?: string | null; ends_at?: string | null; all_day?: boolean };

type Props = {
  chunks: Chunk[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSchedule: (id: string, patch: Patch) => void;
  onCreateAt: (text: string, schedule: Schedule) => Promise<unknown>;
  sidebarOpen: boolean;
  onMenu: OpenMenu;
};

type Mode = "month" | "week";
const HOUR = 48; // px per hour in the week grid
const MIN_SHOWN = 30; // timed items without an end still get a 30-minute block

/** What is being dragged, so drop targets can work out the new time. */
type Drag = { id: string; grabMinutes: number; duration: number; hasEnd: boolean };
type QuickAdd = { x: number; y: number; schedule: Schedule; label: string };

const durationOf = (c: Chunk) =>
  c.ends_at && c.due_at ? Math.max(15, (Date.parse(c.ends_at) - Date.parse(c.due_at)) / 60_000) : c.kind === "event" ? 60 : MIN_SHOWN;

/** True on phone-width screens, where the week view shows three days. */
function useNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 639px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 639px)").matches,
    () => false,
  );
}

export default function CalendarView({ chunks, selectedId, onSelect, onSchedule, onCreateAt, sidebarOpen, onMenu }: Props) {
  const now = useNow();
  const narrow = useNarrow();
  const [mode, setMode] = useState<Mode>("week");
  const [cursor, setCursor] = useState(() => new Date(now));
  const [quick, setQuick] = useState<QuickAdd | null>(null);
  const drag = useRef<Drag | null>(null);

  const scheduled = useMemo(() => chunks.filter((c) => c.due_at), [chunks]);
  const unscheduled = useMemo(() => {
    const rank = (k: string) => (["task", "event", "reminder", "list"].includes(k) ? 0 : 1);
    return chunks.filter((c) => !c.due_at && !c.done && c.status !== "processing").sort((a, b) => rank(a.kind) - rank(b.kind));
  }, [chunks]);

  // Items grouped by local day, sorted by start.
  const byDay = useMemo(() => {
    const m = new Map<string, Chunk[]>();
    for (const c of [...scheduled].sort((a, b) => Date.parse(a.due_at!) - Date.parse(b.due_at!))) {
      const k = dayKey(new Date(c.due_at!));
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  }, [scheduled]);

  const step = (dir: number) =>
    setCursor((d) => (mode === "month" ? new Date(d.getFullYear(), d.getMonth() + dir, 1) : addDays(d, dir * (narrow ? 3 : 7))));

  const startDrag = (e: DragEvent, c: Chunk) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const timed = c.due_at && !c.all_day;
    drag.current = {
      id: c.id,
      grabMinutes: timed ? Math.max(0, ((e.clientY - rect.top) / HOUR) * 60) : 0,
      duration: durationOf(c),
      hasEnd: Boolean(c.ends_at && !c.all_day),
    };
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", c.title ?? c.raw);
  };

  /** Move the dragged item to a day, keeping its time of day (month view). */
  const dropOnDay = (day: Date) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const c = chunks.find((x) => x.id === d.id);
    if (!c) return;
    if (c.due_at) {
      const old = new Date(c.due_at);
      onSchedule(c.id, { due_at: atMinutes(day, minutesIntoDay(old)).toISOString() });
    } else {
      onSchedule(c.id, { due_at: atMinutes(day, 9 * 60).toISOString(), all_day: true, ends_at: null });
    }
  };

  /** Put the dragged item at a time (week view). */
  const dropAt = (day: Date, minutes: number) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const start = atMinutes(day, minutes);
    onSchedule(d.id, {
      due_at: start.toISOString(),
      all_day: false,
      ends_at: d.hasEnd ? new Date(start.getTime() + d.duration * 60_000).toISOString() : null,
    });
  };

  const dropAllDay = (day: Date) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    onSchedule(d.id, { due_at: atMinutes(day, 9 * 60).toISOString(), all_day: true, ends_at: null });
  };

  const dropUnschedule = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    onSchedule(d.id, { due_at: null, ends_at: null, all_day: false });
  };

  const openQuick = (e: React.MouseEvent, schedule: Schedule, label: string) => {
    setQuick({ x: e.clientX, y: e.clientY, schedule, label });
  };

  const days =
    mode === "month" ? monthGrid(cursor) : narrow ? [0, 1, 2].map((i) => startOfDay(addDays(cursor, i))) : weekDays(cursor);
  const title = mode === "month" ? fmtMonth(cursor) : fmtRange(days);

  return (
    <div
      className={`absolute inset-0 flex gap-4 pb-32 pt-4 transition-[padding] duration-300 ${selectedId ? "pr-4 lg:pr-[392px]" : "pr-4"} ${
        sidebarOpen ? "pl-[300px] max-lg:pl-4 max-lg:pt-[480px]" : "pl-4 pt-20 lg:pt-4 lg:pl-20"
      }`}
    >
      <section className="glass flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-3">
          <h2 className="mr-auto min-w-0 truncate max-sm:basis-full text-lg font-semibold tracking-tight text-ink-100">{title}</h2>
          <button
            onClick={() => setCursor(new Date(now))}
            className="rounded-lg border border-ink-700 px-3 py-1 text-sm text-ink-200 transition hover:border-ink-600 hover:text-ink-100"
          >
            Today
          </button>
          <div className="flex">
            <button onClick={() => step(-1)} className="rounded-lg p-1.5 text-ink-300 hover:bg-ink-800 hover:text-ink-100" aria-label="Previous">
              <ChevronLeft className="size-4" />
            </button>
            <button onClick={() => step(1)} className="rounded-lg p-1.5 text-ink-300 hover:bg-ink-800 hover:text-ink-100" aria-label="Next">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="relative grid grid-cols-2 rounded-xl bg-ink-900/80 p-1 text-sm">
            {(["month", "week"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                data-on={mode === m}
                className="relative z-10 px-3 py-1 capitalize text-ink-300 transition data-[on=true]:text-ink-100"
              >
                {mode === m && (
                  <motion.span layoutId="cal-mode" className="absolute inset-0 -z-10 rounded-lg bg-ink-700" transition={{ type: "spring", stiffness: 500, damping: 35 }} />
                )}
                {m}
              </button>
            ))}
          </div>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${mode}:${dayKey(days[0])}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {mode === "month" ? (
              <MonthGrid
                days={days}
                month={cursor.getMonth()}
                now={now}
                byDay={byDay}
                selectedId={selectedId}
                onSelect={onSelect}
                onMenu={onMenu}
                onDragStart={startDrag}
                onDrop={dropOnDay}
                onMore={(d) => {
                  setCursor(d);
                  setMode("week");
                }}
                onEmpty={(e, d) => openQuick(e, { due_at: atMinutes(d, 9 * 60).toISOString(), all_day: true }, fmtDay(d))}
              />
            ) : (
              <WeekGrid
                days={days}
                now={now}
                byDay={byDay}
                selectedId={selectedId}
                drag={drag}
                onSelect={onSelect}
                onMenu={onMenu}
                onDragStart={startDrag}
                onDropAt={dropAt}
                onDropAllDay={dropAllDay}
                onResize={(id, end) => onSchedule(id, { ends_at: end.toISOString() })}
                onEmptyAllDay={(e, d) => openQuick(e, { due_at: atMinutes(d, 9 * 60).toISOString(), all_day: true }, fmtDay(d))}
                onEmptySlot={(e, d, minutes) => {
                  const start = atMinutes(d, minutes);
                  openQuick(
                    e,
                    { due_at: start.toISOString(), ends_at: new Date(start.getTime() + 3_600_000).toISOString(), all_day: false },
                    `${fmtDay(d)}, ${fmtTime(start)}`,
                  );
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </section>

      {!selectedId && <Tray chunks={unscheduled} selectedId={selectedId} onSelect={onSelect} onMenu={onMenu} onDragStart={startDrag} onDrop={dropUnschedule} />}

      <AnimatePresence>
        {quick && (
          <QuickAddPopover
            key={`${quick.x}:${quick.y}`}
            quick={quick}
            onClose={() => setQuick(null)}
            onSubmit={async (text) => {
              setQuick(null);
              await onCreateAt(text, quick.schedule);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ month */

function MonthGrid(p: {
  days: Date[];
  month: number;
  now: number;
  byDay: Map<string, Chunk[]>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMenu: OpenMenu;
  onDragStart: (e: DragEvent, c: Chunk) => void;
  onDrop: (day: Date) => void;
  onMore: (day: Date) => void;
  onEmpty: (e: React.MouseEvent, day: Date) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const today = new Date(p.now);
  return (
    <>
      <div className="grid grid-cols-7 border-b border-white/[0.06] text-center text-[11px] uppercase tracking-wider text-ink-400">
        {p.days.slice(0, 7).map((d) => (
          <div key={d.getDay()} className="py-2">
            {weekdayShort(d)}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {p.days.map((d) => {
          const k = dayKey(d);
          const items = p.byDay.get(k) ?? [];
          const shown = items.slice(0, 3);
          const isToday = sameDay(d, today);
          return (
            <div
              key={k}
              data-month-day={k}
              onClick={(e) => p.onEmpty(e, d)}
              onDragOver={(e) => {
                e.preventDefault();
                if (over !== k) setOver(k);
              }}
              onDragLeave={() => setOver((o) => (o === k ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                p.onDrop(d);
              }}
              className={`group relative flex min-h-0 cursor-pointer flex-col gap-0.5 overflow-hidden border-b border-r border-white/[0.05] p-1.5 transition-colors ${
                over === k ? "bg-accent/15" : "hover:bg-white/[0.02]"
              } ${d.getMonth() !== p.month ? "opacity-40" : ""}`}
            >
              <span
                className={`mb-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs ${
                  isToday ? "bg-accent font-semibold text-white shadow-[0_0_16px] shadow-accent/60" : "text-ink-300"
                }`}
              >
                {d.getDate()}
              </span>
              {shown.map((c) => (
                <Chip key={c.id} chunk={c} selected={c.id === p.selectedId} onSelect={p.onSelect} onMenu={p.onMenu} onDragStart={p.onDragStart} />
              ))}
              {items.length > shown.length && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    p.onMore(d);
                  }}
                  className="px-1 text-left text-[11px] text-ink-400 hover:text-ink-100"
                >
                  +{items.length - shown.length} more
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Chip({
  chunk,
  selected,
  onSelect,
  onMenu,
  onDragStart,
}: {
  chunk: Chunk;
  selected: boolean;
  onSelect: (id: string) => void;
  onMenu: OpenMenu;
  onDragStart: (e: DragEvent, c: Chunk) => void;
}) {
  const color = kindMeta(chunk.kind).color;
  return (
    <button
      draggable
      onDragStart={(e) => onDragStart(e, chunk)}
      onContextMenu={(e) => {
        e.stopPropagation();
        onMenu(e, { type: "chunk", id: chunk.id });
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(chunk.id);
      }}
      className={`chip-in flex w-full min-w-0 shrink-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[11.5px] leading-tight text-ink-100 ring-1 transition ${
        selected ? "ring-white/40" : "ring-transparent hover:ring-white/15"
      } ${chunk.done ? "opacity-50 line-through" : ""}`}
      style={{ background: `${color}1f` }}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
      {!chunk.all_day && chunk.due_at && <span className="shrink-0 tabular-nums text-ink-300">{fmtTime(new Date(chunk.due_at))}</span>}
      <span className="truncate">{chunk.title ?? chunk.raw}</span>
    </button>
  );
}

/* ------------------------------------------------------------------- week */

type Placed = { chunk: Chunk; start: number; end: number; col: number; cols: number };

/** Lay overlapping items side by side: greedy columns inside each cluster of overlaps. */
function place(items: Chunk[], day: Date): Placed[] {
  const dayStart = startOfDay(day).getTime();
  const spans = items
    .map((c) => {
      const start = (Date.parse(c.due_at!) - dayStart) / 60_000;
      return { chunk: c, start, end: Math.min(24 * 60, start + Math.max(durationOf(c), MIN_SHOWN)) };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    for (const p of cluster) out.push({ ...p, cols });
    cluster = [];
  };
  for (const s of spans) {
    if (s.start >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    const used = new Set(cluster.filter((p) => p.end > s.start).map((p) => p.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...s, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  flush();
  return out;
}

function WeekGrid(p: {
  days: Date[];
  now: number;
  byDay: Map<string, Chunk[]>;
  selectedId: string | null;
  drag: React.RefObject<Drag | null>;
  onSelect: (id: string) => void;
  onMenu: OpenMenu;
  onDragStart: (e: DragEvent, c: Chunk) => void;
  onDropAt: (day: Date, minutes: number) => void;
  onDropAllDay: (day: Date) => void;
  onResize: (id: string, end: Date) => void;
  onEmptySlot: (e: React.MouseEvent, day: Date, minutes: number) => void;
  onEmptyAllDay: (e: React.MouseEvent, day: Date) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [ghost, setGhost] = useState<{ key: string; minutes: number; duration: number } | null>(null);
  const [overAllDay, setOverAllDay] = useState<string | null>(null);
  const [resizing, setResizing] = useState<{ id: string; end: number } | null>(null);
  const today = new Date(p.now);
  const cols = `52px repeat(${p.days.length}, minmax(0, 1fr))`;

  // Start the day scrolled to just before 7am.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR - 12;
  }, []);

  const minutesAt = (e: { clientY: number }, el: HTMLElement, offset = 0) => {
    const y = e.clientY - el.getBoundingClientRect().top;
    return Math.min(24 * 60 - 15, Math.max(0, snap((y / HOUR) * 60 - offset)));
  };

  const startResize = (e: ReactPointerEvent, c: Chunk, column: HTMLElement) => {
    e.preventDefault();
    e.stopPropagation();
    const dayStart = startOfDay(new Date(c.due_at!)).getTime();
    const startMin = (Date.parse(c.due_at!) - dayStart) / 60_000;
    let end = startMin + durationOf(c);
    const move = (ev: PointerEvent) => {
      end = Math.max(startMin + 15, Math.min(24 * 60, minutesAt(ev, column)));
      setResizing({ id: c.id, end });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setResizing(null);
      p.onResize(c.id, new Date(dayStart + end * 60_000));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <>
      <div ref={scroller} className="scroll-thin relative min-h-0 flex-1 overflow-y-auto" onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setGhost(null);
      }}>
        {/* Day headers and the all-day row. */}
        <div className="sticky top-0 z-40 grid border-b border-white/[0.06] bg-ink-850" style={{ gridTemplateColumns: cols }}>
          <div />
          {p.days.map((d) => {
            const isToday = sameDay(d, today);
            return (
              <div key={dayKey(d)} className="flex flex-col items-center justify-center gap-0.5 py-2 text-sm min-[900px]:flex-row min-[900px]:items-baseline min-[900px]:gap-1.5">
                <span className="text-[11px] uppercase tracking-wider text-ink-400">{weekdayShort(d)}</span>
                <span
                  className={`grid size-7 place-items-center rounded-full ${
                    isToday ? "bg-accent font-semibold text-white shadow-[0_0_16px] shadow-accent/60" : "text-ink-200"
                  }`}
                >
                  {d.getDate()}
                </span>
              </div>
            );
          })}
          <div className="self-center pr-2 text-right text-[10px] uppercase tracking-wider text-ink-600">all day</div>
          {p.days.map((d) => {
            const k = dayKey(d);
            const items = (p.byDay.get(k) ?? []).filter((c) => c.all_day);
            return (
              <div
                key={k}
                data-allday-day={k}
                onClick={(e) => p.onEmptyAllDay(e, d)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (overAllDay !== k) setOverAllDay(k);
                  setGhost(null);
                }}
                onDragLeave={() => setOverAllDay((o) => (o === k ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOverAllDay(null);
                  p.onDropAllDay(d);
                }}
                className={`flex min-h-9 cursor-pointer flex-col gap-0.5 border-l border-white/[0.05] p-1 transition-colors ${
                  overAllDay === k ? "bg-accent/15" : ""
                }`}
              >
                {items.map((c) => (
                  <Chip key={c.id} chunk={c} selected={c.id === p.selectedId} onSelect={p.onSelect} onMenu={p.onMenu} onDragStart={p.onDragStart} />
                ))}
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ height: 24 * HOUR, gridTemplateColumns: cols }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, i) => (
              <span key={i} className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-ink-600" style={{ top: (i + 1) * HOUR }}>
                {fmtTime(atMinutes(new Date(2000, 0, 1), (i + 1) * 60)).replace(":00", "")}
              </span>
            ))}
          </div>
          {p.days.map((d) => {
            const k = dayKey(d);
            const placed = place((p.byDay.get(k) ?? []).filter((c) => !c.all_day), d);
            const isToday = sameDay(d, today);
            return (
              <div
                key={k}
                data-slot-day={k}
                className="relative cursor-pointer border-l border-white/[0.05]"
                style={{
                  backgroundImage: `linear-gradient(to bottom, rgb(255 255 255 / 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.02) 1px, transparent 1px)`,
                  backgroundSize: `100% ${HOUR}px, 100% ${HOUR / 2}px`,
                }}
                onClick={(e) => p.onEmptySlot(e, d, Math.min(23 * 60 + 30, Math.floor(minutesAt(e, e.currentTarget) / 30) * 30))}
                onDragOver={(e) => {
                  e.preventDefault();
                  const dr = p.drag.current;
                  const minutes = minutesAt(e, e.currentTarget, dr?.grabMinutes ?? 0);
                  const duration = Math.max(dr?.duration ?? MIN_SHOWN, MIN_SHOWN);
                  if (!ghost || ghost.key !== k || ghost.minutes !== minutes) setGhost({ key: k, minutes, duration });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const minutes = minutesAt(e, e.currentTarget, p.drag.current?.grabMinutes ?? 0);
                  setGhost(null);
                  p.onDropAt(d, minutes);
                }}
              >
                {ghost?.key === k && (
                  <div
                    className="pointer-events-none absolute inset-x-1 z-10 rounded-lg border border-dashed border-accent/80 bg-accent/15 px-2 py-1 text-[11px] text-ink-100"
                    style={{ top: (ghost.minutes / 60) * HOUR, height: (ghost.duration / 60) * HOUR - 2 }}
                  >
                    {fmtTime(atMinutes(d, ghost.minutes))}
                  </div>
                )}

                {placed.map(({ chunk: c, start, end, col, cols }) => {
                  const color = kindMeta(c.kind).color;
                  const shownEnd = resizing?.id === c.id ? resizing.end : end;
                  const height = Math.max(((shownEnd - start) / 60) * HOUR - 2, 18);
                  const compact = height < 40 || cols > 2;
                  return (
                    <div
                      key={c.id}
                      draggable={resizing?.id !== c.id}
                      onDragStart={(e) => p.onDragStart(e, c)}
                      onDragEnd={() => setGhost(null)}
                      onContextMenu={(e) => {
                        e.stopPropagation();
                        p.onMenu(e, { type: "chunk", id: c.id });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        p.onSelect(c.id);
                      }}
                      className={`chip-in group absolute z-20 overflow-hidden rounded-lg transition-[top,height,left,width] duration-200 border-l-[3px] px-2 py-1 text-left text-[11.5px] leading-tight shadow-md shadow-black/30 ring-1 ${
                        c.id === p.selectedId ? "ring-white/50" : "ring-white/[0.06] hover:ring-white/20"
                      } ${c.done ? "opacity-50" : ""}`}
                      style={{
                        top: (start / 60) * HOUR + 1,
                        height,
                        left: `calc(${(col / cols) * 100}% + 2px)`,
                        width: `calc(${100 / cols}% - 4px)`,
                        borderLeftColor: color,
                        background: `color-mix(in oklab, ${color} 18%, #11141c)`,
                      }}
                    >
                      <div className={`truncate font-medium text-ink-100 ${c.done ? "line-through" : ""}`}>
                        {compact && <span className="mr-1 font-normal tabular-nums text-ink-300">{fmtTime(new Date(c.due_at!))}</span>}
                        {c.title ?? c.raw}
                      </div>
                      {!compact && (
                        <div className="truncate tabular-nums text-ink-300">
                          {fmtTime(new Date(c.due_at!))}
                          {(c.ends_at || resizing?.id === c.id) && ` – ${fmtTime(atMinutes(d, shownEnd))}`}
                        </div>
                      )}
                      <div
                        onPointerDown={(e) => startResize(e, c, e.currentTarget.parentElement!.parentElement as HTMLElement)}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 transition group-hover:opacity-100"
                        title="Drag to change the end time"
                      >
                        <div className="mx-auto mt-0.5 h-1 w-6 rounded-full bg-white/40" />
                      </div>
                    </div>
                  );
                })}

                {isToday && (
                  <div className="pointer-events-none absolute inset-x-0 z-30 flex items-center" style={{ top: (minutesIntoDay(today) / 60) * HOUR }}>
                    <span className="-ml-1 size-2 rounded-full bg-rose-400 shadow-[0_0_8px] shadow-rose-400" />
                    <span className="h-px flex-1 bg-rose-400/80" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------- tray */

function Tray(p: {
  chunks: Chunk[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMenu: OpenMenu;
  onDragStart: (e: DragEvent, c: Chunk) => void;
  onDrop: () => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        p.onDrop();
      }}
      className={`glass hidden w-60 shrink-0 flex-col overflow-hidden rounded-3xl transition xl:flex ${over ? "ring-2 ring-accent/60" : ""}`}
    >
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3 text-sm font-medium text-ink-200">
        <Inbox className="size-4 text-ink-400" />
        Unscheduled
        <span className="ml-auto text-xs text-ink-400">{p.chunks.length}</span>
      </div>
      <p className="px-4 pt-2 text-[11px] leading-snug text-ink-400">Drag onto the calendar to plan it. Drop here to unschedule.</p>
      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-3">
        {p.chunks.length === 0 && (
          <div className="mt-6 flex flex-col items-center gap-2 text-center text-xs text-ink-400">
            <CalendarX2 className="size-5" />
            Everything has a time.
          </div>
        )}
        <AnimatePresence initial={false}>
          {p.chunks.map((c) => {
            const meta = kindMeta(c.kind);
            return (
              <motion.div key={c.id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
              <button
                draggable
                onDragStart={(e) => p.onDragStart(e, c)}
                onClick={() => p.onSelect(c.id)}
                onContextMenu={(e) => p.onMenu(e, { type: "chunk", id: c.id })}
                className={`flex w-full cursor-grab items-start gap-2 rounded-xl border bg-ink-850/80 px-2.5 py-2 text-left text-[12.5px] leading-snug text-ink-100 transition active:cursor-grabbing ${
                  c.id === p.selectedId ? "border-white/30" : "border-white/[0.06] hover:border-white/15"
                }`}
              >
                <meta.icon className="mt-0.5 size-3.5 shrink-0" style={{ color: meta.color }} />
                <span className="line-clamp-2">{c.title ?? c.raw}</span>
              </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </aside>
  );
}

/* -------------------------------------------------------------- quick add */

function QuickAddPopover({ quick, onClose, onSubmit }: { quick: QuickAdd; onClose: () => void; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  const W = 300;
  const left = Math.max(12, Math.min(quick.x - W / 2, (typeof window === "undefined" ? 1200 : window.innerWidth) - W - 12));
  const top = Math.max(12, quick.y + 12);
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <motion.form
        initial={{ opacity: 0, y: -6, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -6, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 500, damping: 32 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onSubmit(text.trim());
        }}
        className="glass fixed z-50 rounded-2xl p-3 shadow-2xl shadow-black/50"
        style={{ left, top, width: W }}
      >
        <div className="mb-2 text-[11px] uppercase tracking-wider text-ink-400">{quick.label}</div>
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          placeholder="What's happening?"
          className="h-9 w-full rounded-lg border border-ink-700 bg-ink-900/70 px-3 text-sm text-ink-100 outline-none transition placeholder:text-ink-600 focus:border-accent/60"
        />
        <div className="mt-2 flex items-center justify-between text-[11px] text-ink-400">
          <span>Sorted by AI, kept at this time</span>
          <button type="submit" disabled={!text.trim()} className="flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-white disabled:opacity-40">
            <Check className="size-3" /> Add
          </button>
        </div>
      </motion.form>
    </>
  );
}
