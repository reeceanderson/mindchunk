"use client";

import { useEffect } from "react";
import { motion, useDragControls } from "motion/react";

/**
 * A bottom sheet for phones: dims the page, slides up, and closes on a tap outside,
 * Esc, or a downward swipe on its handle. Render it inside <AnimatePresence>.
 */
export default function Sheet({
  label,
  onClose,
  children,
  full = false,
  z = "z-50",
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Tall sheet (detail view) instead of one sized to its content. */
  full?: boolean;
  z?: string;
}) {
  const drag = useDragControls();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className={`fixed inset-0 ${z}`}>
      <motion.div
        className="absolute inset-0 bg-black/55"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={label}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => (info.offset.y > 90 || info.velocity.y > 500) && onClose()}
        className={`absolute inset-x-0 bottom-0 flex flex-col rounded-t-[28px] border-t border-ink-600 bg-ink-850 shadow-2xl shadow-black/60 ${
          full ? "top-[calc(env(safe-area-inset-top)+44px)]" : "max-h-[calc(100%-env(safe-area-inset-top)-44px)]"
        }`}
      >
        <div onPointerDown={(e) => drag.start(e)} className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center">
          <span className="h-1.5 w-10 rounded-full bg-ink-600" />
        </div>
        {children}
      </motion.section>
    </div>
  );
}
