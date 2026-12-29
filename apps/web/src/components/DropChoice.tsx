"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";

export type DropOption = { label: string; icon: LucideIcon; onPick: () => void };

/**
 * A small menu at the point where a card was dropped on another card, asking what the
 * drop means. Clicking away or Esc picks nothing (`onDismiss`).
 */
export default function DropChoice({ x, y, title, options, onDismiss }: { x: number; y: number; title: string; options: DropOption[]; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && onDismiss();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    ref.current?.querySelector("button")?.focus();
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
    };
  }, [onDismiss]);
  if (typeof document === "undefined") return null;
  const W = 270;
  const left = Math.min(Math.max(x - W / 2, 12), window.innerWidth - W - 12);
  const top = Math.min(y + 12, window.innerHeight - 60 - options.length * 44);
  return createPortal(
    <motion.div
      ref={ref}
      // Grows out of the point where the card was dropped (origin-aware).
      initial={{ opacity: 0, scale: 0.8, filter: "blur(6px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.9, filter: "blur(4px)" }}
      transition={{ type: "spring", stiffness: 520, damping: 32 }}
      style={{ left, top, width: W, transformOrigin: `${x - left}px ${y - top}px` }}
      className="glass-menu fixed z-[70] rounded-2xl p-1.5"
      role="menu"
      aria-label={title}
    >
      <div className="truncate px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-400">{title}</div>
      {options.map((o) => (
        <button
          key={o.label}
          role="menuitem"
          onClick={o.onPick}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-ink-100 outline-none transition hover:bg-white/[0.06] focus-visible:bg-white/[0.08]"
        >
          <o.icon className="size-4 shrink-0 text-ink-300" />
          <span className="min-w-0 flex-1 truncate">{o.label}</span>
        </button>
      ))}
    </motion.div>,
    document.body,
  );
}
