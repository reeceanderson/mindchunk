"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/** Full-screen view of a capture's pictures. Arrow keys or the side buttons step through them. */
export default function Lightbox({ urls, start, onClose }: { urls: string[]; start: number | null; onClose: () => void }) {
  const [i, setI] = useState(start ?? 0);
  const [prevStart, setPrevStart] = useState(start);
  if (start !== prevStart) {
    setPrevStart(start);
    if (start !== null) setI(start);
  }
  const open = start !== null && urls.length > 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key === "ArrowRight") setI((x) => (x + 1) % urls.length);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + urls.length) % urls.length);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, urls.length, onClose]);

  if (typeof document === "undefined") return null;
  const step = (d: number) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setI((x) => (x + d + urls.length) % urls.length);
  };
  const btn = "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70";
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="fixed inset-0 z-[100] grid place-items-center bg-black/90 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)]"
          role="dialog"
          aria-label="Picture"
          data-lightbox
        >
          <motion.img
            key={urls[i]}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            src={urls[i]}
            alt=""
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
          <button onClick={(e) => (e.stopPropagation(), onClose())} className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-black/50 text-white" aria-label="Close">
            <X className="size-5" />
          </button>
          {urls.length > 1 && (
            <>
              <button onClick={step(-1)} className={`${btn} left-3`} aria-label="Previous picture">
                <ChevronLeft className="size-5" />
              </button>
              <button onClick={step(1)} className={`${btn} right-3`} aria-label="Next picture">
                <ChevronRight className="size-5" />
              </button>
              <div className="absolute bottom-[calc(env(safe-area-inset-bottom)+16px)] rounded-full bg-black/50 px-3 py-1 text-xs text-white/80">
                {i + 1} / {urls.length}
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
