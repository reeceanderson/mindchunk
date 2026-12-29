"use client";

import { useState } from "react";
import { Check, CornerDownRight, Image as ImageIcon, Link2, ListChecks, Plus, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import { domainOf, formatWhen, kindMeta, relativeTime } from "./kinds";

/** A card's subtasks, oldest first (done ones included: they show ticked until archived away). */
export function subtasksOf(all: Chunk[], id: string): Chunk[] {
  return all.filter((c) => c.parent_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** "2/5" progress for a card with subtasks. */
export function progressOf(subs: Chunk[]) {
  return { done: subs.filter((s) => s.done).length, total: subs.length };
}

/**
 * Subtasks as a checklist: tick one off, open it (its own card), and in the edit panel
 * take it out or add a new one.
 */
export default function SubtaskList({
  subtasks,
  onToggle,
  onOpen,
  onDetach,
  onAdd,
  max,
  size = "md",
}: {
  subtasks: Chunk[];
  onToggle: (id: string, done: boolean) => void;
  onOpen?: (id: string, e: React.MouseEvent) => void;
  onDetach?: (id: string) => void;
  onAdd?: (text: string) => void;
  /** Show at most this many, then "+N more". */
  max?: number;
  size?: "sm" | "md" | "lg";
}) {
  const [text, setText] = useState("");
  const shown = max ? subtasks.slice(0, max) : subtasks;
  const box = size === "lg" ? "size-5" : "size-4";
  const font = size === "lg" ? "text-[15px]" : size === "sm" ? "text-[13px]" : "text-sm";
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div onClick={stop} onKeyDown={stop}>
      <ul className="space-y-0.5">
        {shown.map((s) => (
          <li key={s.id} className="group/sub flex items-center gap-2 rounded-lg py-0.5 pr-1 transition hover:bg-white/[0.04]">
            <button
              type="button"
              role="checkbox"
              aria-checked={s.done}
              aria-label={s.done ? `Mark "${s.title ?? s.raw}" not done` : `Mark "${s.title ?? s.raw}" done`}
              onClick={() => onToggle(s.id, !s.done)}
              className={`grid ${box} shrink-0 place-items-center rounded-md border transition max-md:size-6 ${s.done ? "border-k-task bg-k-task text-ink-950" : "border-ink-600 hover:border-ink-400"}`}
            >
              {s.done && <Check className="size-3" strokeWidth={3} />}
            </button>
            <button
              type="button"
              onClick={(e) => onOpen?.(s.id, e)}
              disabled={!onOpen}
              className={`min-w-0 flex-1 truncate py-0.5 text-left transition max-md:min-h-8 ${font} ${s.done ? "text-ink-400 line-through" : "text-ink-200"} ${onOpen ? "hover:text-ink-50" : ""}`}
            >
              {s.title ?? s.raw}
            </button>
            {onDetach && (
              <button
                type="button"
                onClick={() => onDetach(s.id)}
                className="shrink-0 text-ink-600 opacity-0 transition group-hover/sub:opacity-100 hover:text-rose-300 focus:opacity-100 max-md:opacity-100"
                aria-label={`Take "${s.title ?? s.raw}" out of the subtasks`}
                title="Take it out (it becomes its own card)"
              >
                <X className="size-3.5" />
              </button>
            )}
          </li>
        ))}
        {max && subtasks.length > max && <li className="pl-6 text-xs text-ink-400">+{subtasks.length - max} more</li>}
      </ul>
      {onAdd && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onAdd(text.trim());
            setText("");
          }}
          className="mt-1 flex items-center gap-2"
        >
          <Plus className="size-4 shrink-0 text-ink-600" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Add a subtask"
            aria-label="Add a subtask"
            className={`h-8 flex-1 bg-transparent outline-none placeholder:text-ink-600 ${font}`}
          />
        </form>
      )}
    </div>
  );
}

/**
 * Subtasks as small cards inside their parent's card in the feed: kind, title, a few
 * facts, and a tick to mark them done. Clicking one opens its own actions card.
 */
export function MiniCards({
  subtasks,
  onToggle,
  onOpen,
  onMore,
  max = 4,
}: {
  subtasks: Chunk[];
  onToggle: (id: string, done: boolean) => void;
  onOpen: (id: string, e: React.MouseEvent) => void;
  /** Opens the parent, where every subtask is listed. */
  onMore: (e: React.MouseEvent) => void;
  max?: number;
}) {
  const shown = subtasks.slice(0, max);
  return (
    <div className="space-y-1.5" onKeyDown={(e) => e.stopPropagation()}>
      {shown.map((s) => {
        const meta = kindMeta(s.kind);
        const title = s.title ?? s.raw;
        const items = s.items.length ? `${s.items.filter((i) => i.done).length}/${s.items.length}` : null;
        return (
          <div
            key={s.id}
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(s.id, e);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                // From the keyboard the card opens under the mini card, not at a pointer.
                onOpen(s.id, { clientX: 0, clientY: 0, preventDefault: () => {}, type: "click", currentTarget: e.currentTarget } as unknown as React.MouseEvent);
              }
            }}
            className={`group/mini relative rounded-xl border border-white/[0.07] bg-ink-900/70 py-2 pl-3 pr-2 transition hover:border-white/20 hover:bg-ink-900 ${s.done ? "opacity-60" : ""}`}
            style={{ boxShadow: `inset 2px 0 0 ${meta.color}` }}
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider" style={{ color: meta.color }}>
                  <meta.icon className="size-2.5" />
                  {meta.label}
                  <span className="ml-1 truncate normal-case tracking-normal text-ink-600">{relativeTime(s.created_at)}</span>
                </div>
                <div className={`mt-0.5 line-clamp-2 text-[13px] font-medium leading-snug ${s.done ? "text-ink-400 line-through" : "text-ink-100"}`}>{title}</div>
                {(s.due_at || items || s.url || s.images.length > 0) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {s.due_at && (
                      <span className="rounded-full bg-k-reminder/10 px-1.5 py-px text-k-reminder" title={formatWhen(s.due_at)}>
                        ⏰ {relativeTime(s.due_at)}
                      </span>
                    )}
                    {items && (
                      <span className="flex items-center gap-1 text-ink-400">
                        <ListChecks className="size-3" />
                        {items}
                      </span>
                    )}
                    {s.url && (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        title={s.url}
                        className="flex min-w-0 items-center gap-1 text-k-link hover:underline"
                      >
                        <Link2 className="size-3 shrink-0" />
                        <span className="truncate">{domainOf(s.url)}</span>
                      </a>
                    )}
                    {s.images.length > 0 && (
                      <span className="flex items-center gap-1 text-ink-400">
                        <ImageIcon className="size-3" />
                        {s.images.length}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                role="checkbox"
                aria-checked={s.done}
                aria-label={s.done ? `Mark "${title}" not done` : `Mark "${title}" done`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(s.id, !s.done);
                }}
                className={`grid size-5 shrink-0 place-items-center rounded-full border transition max-md:size-7 ${s.done ? "border-k-task bg-k-task text-ink-950" : "border-ink-600 text-transparent hover:border-k-task hover:text-k-task"}`}
              >
                <Check className="size-3" strokeWidth={3} />
              </button>
            </div>
          </div>
        );
      })}
      {subtasks.length > max && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMore(e);
          }}
          className="w-full rounded-xl border border-dashed border-white/10 py-1.5 text-xs text-ink-400 transition hover:border-white/25 hover:text-ink-100"
        >
          +{subtasks.length - max} more subtask{subtasks.length - max === 1 ? "" : "s"}
        </button>
      )}
    </div>
  );
}

/** "↳ Subtask of …" above a card's title: opens the parent. */
export function ParentLine({ parent, onOpen, size = "md" }: { parent: Chunk; onOpen?: (id: string, e: React.MouseEvent) => void; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen?.(parent.id, e);
      }}
      disabled={!onOpen}
      className={`flex max-w-full items-center gap-1 text-ink-400 transition enabled:hover:text-ink-100 ${size === "sm" ? "text-[11px]" : "text-xs"}`}
    >
      <CornerDownRight className="size-3 shrink-0" />
      <span className="truncate">Subtask of {parent.title ?? parent.raw}</span>
    </button>
  );
}
