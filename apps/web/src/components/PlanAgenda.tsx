"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";
import { kindMeta, tagColor } from "./kinds";
import { useNow } from "./useNow";
import { addDays, dayKey, fmtMonth, fmtTime, sameDay, startOfDay, weekDays, withRepeats } from "./calendarDates";

type Props = {
  chunks: Chunk[];
  selectedId: string | null;
  /** Opens a capture's actions card. */
  onSelect: (id: string, e: React.MouseEvent) => void;
  onMenu: OpenMenu;
};

/**
 * Plan on a phone: a week strip to pick the day, that day's list in time order, and
 * the not-yet-scheduled captures folded away underneath. The week grid is too
 * cramped to use at this width.
 */
export default function PlanAgenda({ chunks, selectedId, onSelect, onMenu }: Props) {
  const now = useNow();
  const [day, setDay] = useState(() => startOfDay(new Date(now)));
  const [trayOpen, setTrayOpen] = useState(false);
  const week = weekDays(day);
  const today = new Date(now);

  const byDay = useMemo(() => {
    const m = new Map<string, Chunk[]>();
    for (const c of withRepeats(chunks, addDays(day, -7), addDays(day, 14))) {
      if (!c.due_at) continue;
      const k = dayKey(new Date(c.due_at));
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    for (const list of m.values())
      list.sort((a, b) => Number(b.all_day) - Number(a.all_day) || Date.parse(a.due_at!) - Date.parse(b.due_at!));
    return m;
  }, [chunks, day]);

  const unscheduled = useMemo(() => chunks.filter((c) => !c.due_at && !c.done && c.status !== "processing"), [chunks]);
  const items = byDay.get(dayKey(day)) ?? [];
  const dayName = `${day.toLocaleDateString(undefined, { weekday: "long" })} ${day.getDate()}`;

  return (
    <div className="scroll-thin absolute inset-0 overflow-y-auto px-3 pb-40 pt-[calc(var(--bar-h,170px)+4px)]">
      <div className="flex items-center gap-1">
        <h2 className="ml-1 flex-1 text-[15px] font-semibold">{fmtMonth(day)}</h2>
        <button onClick={() => setDay(addDays(day, -7))} aria-label="Previous week" className="grid size-11 place-items-center rounded-none text-ink-200">
          <ChevronLeft className="size-[18px]" />
        </button>
        <button onClick={() => setDay(startOfDay(new Date(now)))} className="h-[34px] rounded-none border border-ink-700 bg-ink-850 px-3 text-[13px] text-ink-200">
          Today
        </button>
        <button onClick={() => setDay(addDays(day, 7))} aria-label="Next week" className="grid size-11 place-items-center rounded-none text-ink-200">
          <ChevronRight className="size-[18px]" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-1.5">
        {week.map((d) => {
          const on = sameDay(d, day);
          const isToday = sameDay(d, today);
          const first = byDay.get(dayKey(d))?.[0];
          return (
            <button
              key={dayKey(d)}
              onClick={() => setDay(startOfDay(d))}
              aria-pressed={on}
              aria-label={d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              className={`flex h-16 flex-col items-center justify-center gap-0.5 rounded-2xl transition ${
                on ? "bg-accent text-ink-950" : `border bg-ink-850 text-ink-200 ${isToday ? "border-accent/60" : "border-ink-700"}`
              }`}
            >
              <span className={`text-[11px] ${on ? "font-medium" : "text-ink-400"}`}>{d.toLocaleDateString(undefined, { weekday: "short" })}</span>
              <span className="text-lg font-semibold leading-none">{d.getDate()}</span>
              <span className="size-[5px] rounded-none" style={{ background: first ? (on ? "#0b0b0b" : kindMeta(first.kind).color) : "transparent" }} />
            </button>
          );
        })}
      </div>

      <h3 className="mx-1 mb-2.5 mt-5 text-[13px] font-medium text-ink-400">
        {dayName} · {items.length === 0 ? "nothing planned" : `${items.length} thing${items.length === 1 ? "" : "s"}`}
      </h3>
      <div className="space-y-2.5">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((c) => {
            const meta = kindMeta(c.kind);
            const start = new Date(c.due_at!);
            const end = c.ends_at ? new Date(c.ends_at) : null;
            return (
              <motion.article
                key={c.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: c.done ? 0.55 : 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-stretch gap-3"
              >
                <div className="w-[68px] shrink-0 pt-3 text-right text-[13px] leading-tight text-ink-300">
                  {c.all_day ? "All day" : fmtTime(start)}
                  {end && !c.all_day && <div className="mt-0.5 text-[11px] text-ink-400">to {fmtTime(end)}</div>}
                </div>
                <div
                  className={`flex min-w-0 flex-1 items-start rounded-2xl border bg-ink-850 ${selectedId === c.id ? "border-ink-100/30" : "border-ink-700"}`}
                  style={{ borderLeft: `3px solid ${meta.color}` }}
                >
                  <button onClick={(e) => onSelect(c.id, e)} className="min-w-0 flex-1 px-3 py-2.5 text-left">
                    <div className={`truncate text-[15px] font-semibold ${c.done ? "line-through" : ""}`}>
                      {c.title ?? c.raw}
                      {c.repeat && <span className="ml-1 font-normal text-accent" title={`Repeats ${c.repeat}`}>↻</span>}
                    </div>
                    <div className="truncate text-xs text-ink-400">
                      <span style={{ color: meta.color }}>{meta.label}</span>
                      {c.tags[0] && (
                        <>
                          {" · "}
                          <span style={{ color: tagColor(c.tags[0], 0.85) }}>#{c.tags[0]}</span>
                        </>
                      )}
                    </div>
                  </button>
                  <button onClick={(e) => onMenu(e, { type: "chunk", id: c.id })} aria-label={`Actions for ${c.title ?? c.raw}`} className="grid size-11 shrink-0 place-items-center text-ink-400">
                    <MoreHorizontal className="size-4" />
                  </button>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>

      {unscheduled.length > 0 && (
        <div className="mt-5">
          <button
            onClick={() => setTrayOpen(!trayOpen)}
            aria-expanded={trayOpen}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-ink-600 text-sm text-ink-200"
          >
            Not scheduled yet · {unscheduled.length}
            <ChevronDown className={`size-4 transition-transform ${trayOpen ? "rotate-180" : ""}`} />
          </button>
          <AnimatePresence initial={false}>
            {trayOpen && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <ul className="mt-2 overflow-hidden rounded-2xl bg-ink-850 [&>*+*]:border-t [&>*+*]:border-ink-700/70">
                  {unscheduled.map((c) => {
                    const meta = kindMeta(c.kind);
                    return (
                      <li key={c.id} className="flex items-center">
                        <button onClick={(e) => onSelect(c.id, e)} className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-3 text-left">
                          <meta.icon className="size-4 shrink-0" style={{ color: meta.color }} />
                          <span className="truncate text-[15px]">{c.title ?? c.raw}</span>
                        </button>
                        <button onClick={(e) => onMenu(e, { type: "chunk", id: c.id })} aria-label={`Actions for ${c.title ?? c.raw}`} className="grid size-11 shrink-0 place-items-center text-ink-400">
                          <MoreHorizontal className="size-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
          <p className="mx-1 mt-2 text-xs text-ink-400">Open one and set a time to put it on the plan.</p>
        </div>
      )}
    </div>
  );
}
