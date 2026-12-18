"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, RotateCcw, Trash2, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import { kindMeta } from "./kinds";
import { useIsPhone } from "./useIsPhone";
import { useNow } from "./useNow";
import Sheet from "./Sheet";

/** How long a done capture stays in the archive before it is deleted for good. */
export const ARCHIVE_DAYS = 7;
const DAY = 86_400_000;

type Props = {
  open: boolean;
  chunks: Chunk[];
  onClose: () => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onOpen: (id: string, e: React.MouseEvent) => void;
};

/** Done captures, newest first, each with the days it has left before it's deleted. */
export default function ArchivePanel(p: Props) {
  const phone = useIsPhone();
  return (
    <AnimatePresence>
      {p.open &&
        (phone ? (
          <Sheet label="Archive" onClose={p.onClose} z="z-40">
            <List {...p} phone />
          </Sheet>
        ) : (
          <Modal onClose={p.onClose}>
            <List {...p} phone={false} />
          </Modal>
        ))}
    </AnimatePresence>
  );
}

function Modal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <motion.div className="fixed inset-0 z-40 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        role="dialog"
        aria-label="Archive"
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 340, damping: 30 }}
        className="glass relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-3xl"
      >
        <button onClick={onClose} className="absolute right-4 top-4 rounded-lg p-1.5 text-ink-400 hover:bg-white/5 hover:text-ink-100" aria-label="Close">
          <X className="size-4" />
        </button>
        {children}
      </motion.div>
    </motion.div>
  );
}

function List({ chunks, onRestore, onDelete, onOpen, phone }: Props & { phone: boolean }) {
  const now = useNow();
  const done = chunks
    .filter((c) => c.done)
    .sort((a, b) => Date.parse(b.done_at ?? b.updated_at) - Date.parse(a.done_at ?? a.updated_at));

  return (
    <div className={`flex min-h-0 flex-col ${phone ? "px-4 pb-[calc(env(safe-area-inset-bottom)+20px)]" : "p-6"}`}>
      <div className="mb-1 flex items-center gap-2">
        <Archive className="size-4 text-ink-300" />
        <h2 className={`font-semibold tracking-tight ${phone ? "text-xl" : "text-lg"}`}>Archive</h2>
        <span className="text-sm text-ink-400">{done.length}</span>
      </div>
      <p className="mb-4 text-sm text-ink-400">Things you mark done wait here for {ARCHIVE_DAYS} days, then they&apos;re deleted.</p>

      {done.length === 0 ? (
        <div className="grid place-items-center rounded-2xl border border-dashed border-ink-700 py-10 text-sm text-ink-400">Nothing done yet</div>
      ) : (
        <ul className="scroll-thin -mx-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1">
          <AnimatePresence initial={false}>
            {done.map((c) => {
              const meta = kindMeta(c.kind);
              const since = Date.parse(c.done_at ?? c.updated_at);
              const left = Math.min(ARCHIVE_DAYS, Math.max(0, Math.ceil((since + ARCHIVE_DAYS * DAY - now) / DAY)));
              return (
                <motion.li
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="flex items-center gap-2 rounded-2xl bg-ink-800/80 pr-1.5"
                >
                  <button onClick={(e) => onOpen(c.id, e)} className={`flex min-w-0 flex-1 items-center gap-3 px-3 text-left ${phone ? "py-3" : "py-2.5"}`}>
                    <meta.icon className="size-4 shrink-0" style={{ color: meta.color }} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-ink-300 line-through decoration-ink-600 ${phone ? "text-[15px]" : "text-sm"}`}>{c.title ?? c.raw}</span>
                      <span className={`block text-xs ${left <= 1 ? "text-rose-300/80" : "text-ink-400"}`}>
                        {left === 0 ? "Deleted soon" : `Deleted in ${left} day${left === 1 ? "" : "s"}`}
                      </span>
                    </span>
                  </button>
                  <button
                    onClick={() => onRestore(c.id)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs text-ink-200 transition hover:bg-white/[0.06] ${phone ? "h-10" : "h-8"}`}
                  >
                    <RotateCcw className="size-3.5" /> Restore
                  </button>
                  <button
                    onClick={() => onDelete(c.id)}
                    aria-label={`Delete ${c.title ?? "capture"} now`}
                    className={`grid shrink-0 place-items-center rounded-xl text-rose-300/80 transition hover:bg-rose-500/10 hover:text-rose-200 ${phone ? "size-10" : "size-8"}`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
