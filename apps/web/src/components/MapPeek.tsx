"use client";

import { AnimatePresence, motion } from "motion/react";
import { MoreHorizontal, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";
import { formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";

/** A phone's small preview of the tapped map bubble, above the capture box. */
export default function MapPeek({ chunk, onOpen, onClose, onMenu }: { chunk: Chunk | null; onOpen: () => void; onClose: () => void; onMenu: OpenMenu }) {
  return (
    <AnimatePresence>
      {chunk && (
        <motion.section
          key="peek"
          aria-label={chunk.title ?? chunk.raw}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="absolute inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+92px)] z-30 flex items-center gap-1 rounded-[22px] border border-ink-600 bg-ink-850 py-2 pl-4 pr-1.5 shadow-2xl shadow-black/60 md:hidden"
        >
          <button onClick={onOpen} className="min-w-0 flex-1 py-1 text-left">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider" style={{ color: kindMeta(chunk.kind).color }}>
              {kindMeta(chunk.kind).label}
              {chunk.due_at && (
                <span className="normal-case tracking-normal text-k-reminder" title={formatWhen(chunk.due_at)}>
                  · {relativeTime(chunk.due_at)}
                </span>
              )}
            </div>
            <div className="truncate text-base font-semibold">{chunk.title ?? chunk.raw}</div>
            {chunk.tags[0] && (
              <div className="truncate text-[13px]" style={{ color: tagColor(chunk.tags[0], 0.85) }}>
                #{chunk.tags[0]}
              </div>
            )}
          </button>
          <button onClick={onOpen} className="h-11 shrink-0 rounded-[14px] bg-ink-700 px-4 text-sm font-medium text-ink-100">
            Open
          </button>
          <button onClick={(e) => onMenu(e, { type: "chunk", id: chunk.id })} aria-label="Actions" className="grid size-11 shrink-0 place-items-center text-ink-300">
            <MoreHorizontal className="size-4" />
          </button>
          <button onClick={onClose} aria-label="Close preview" className="grid size-11 shrink-0 place-items-center text-ink-400">
            <X className="size-4" />
          </button>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
