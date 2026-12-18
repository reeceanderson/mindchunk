"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";

export type MenuItem =
  | {
      label: string;
      icon?: LucideIcon;
      onSelect: () => void;
      /** Red, and needs a second click: the first one asks "Click again to …". */
      danger?: boolean;
      hint?: string;
      color?: string;
    }
  | { separator: true }
  | { heading: string };

export type MenuState = { id: number; x: number; y: number; items: MenuItem[] };

/**
 * A right-click menu in the app's glass style. Opens at the cursor, stays on screen,
 * closes on Esc, a click elsewhere, scrolling or resizing. Arrow keys move between items.
 */
export default function ContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState<number | null>(null);

  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === "ArrowDown" ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
      buttons[next]?.focus();
    };
    const close = () => onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("contextmenu", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    window.addEventListener("wheel", close, { passive: true });
    // Next frame, so the click that opened the menu can't take focus back.
    const raf = requestAnimationFrame(() => ref.current?.querySelector("button")?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("contextmenu", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("wheel", close);
    };
  }, [onClose]);

  // Keep the whole menu on screen: flip left/up when it would overflow.
  const place = (el: HTMLDivElement | null) => {
    ref.current = el;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const x = menu.x + width + 8 > window.innerWidth ? Math.max(8, menu.x - width) : menu.x;
    const y = menu.y + height + 8 > window.innerHeight ? Math.max(8, menu.y - height) : menu.y;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  };

  return (
    <motion.div
      ref={place}
      role="menu"
      initial={{ opacity: 0, scale: 0.96, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 600, damping: 36 }}
      onContextMenu={(e) => e.preventDefault()}
      className="glass fixed z-[60] min-w-52 !bg-ink-850/[0.97] max-w-72 origin-top-left rounded-2xl p-1.5 text-sm shadow-2xl shadow-black/60"
      style={{ left: menu.x, top: menu.y }}
    >
      {menu.items.map((item, i) => {
        if ("separator" in item) return <div key={i} className="mx-2 my-1 h-px bg-white/[0.07]" />;
        if ("heading" in item)
          return (
            <div key={i} className="px-2.5 pb-1 pt-1.5 text-[10.5px] font-medium uppercase tracking-wider text-ink-400">
              {item.heading}
            </div>
          );
        const isArmed = armed === i;
        return (
          <button
            key={i}
            role="menuitem"
            onClick={() => {
              if (item.danger && !isArmed) return setArmed(i);
              onClose();
              item.onSelect();
            }}
            onMouseLeave={() => isArmed && setArmed(null)}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left outline-none transition-colors ${
              item.danger
                ? isArmed
                  ? "bg-rose-500/20 text-rose-200"
                  : "text-rose-300 hover:bg-rose-500/10 focus-visible:bg-rose-500/10"
                : "text-ink-200 hover:bg-white/[0.06] hover:text-ink-100 focus-visible:bg-white/[0.06]"
            }`}
          >
            {item.icon && <item.icon className="size-3.5 shrink-0 opacity-80" style={item.color ? { color: item.color } : undefined} />}
            <span className="min-w-0 flex-1 truncate">{isArmed ? `Click again to ${item.label.toLowerCase()}` : item.label}</span>
            {item.hint && !isArmed && <span className="shrink-0 text-xs text-ink-600">{item.hint}</span>}
          </button>
        );
      })}
    </motion.div>
  );
}

/** Copies text, also on plain-http home-server addresses where navigator.clipboard is missing. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old way */
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  return ok;
}

/** What was right-clicked. */
export type MenuTarget = { type: "chunk"; id: string } | { type: "tag"; tag: string };
export type OpenMenu = (
  e: { clientX: number; clientY: number; preventDefault: () => void; type?: string; currentTarget?: EventTarget | null },
  target: MenuTarget,
) => void;
