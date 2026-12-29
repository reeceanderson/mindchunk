"use client";

import { useState } from "react";
import { Check, CornerDownRight, Plus, X } from "lucide-react";
import type { Chunk } from "./useChunks";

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
