"use client";

/** Motion helpers: the magnetic pull (adapted from Animate UI), the rubber band and origin-aware menus. */

import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useSpring, type MotionValue } from "motion/react";

// ---------------------------------------------------------------------------------------
// Magnetic (Animate UI): the element leans toward a pointer that comes near it, which also
// makes a small target easier to hit (Fitts's law). It springs back when the pointer leaves.
// ---------------------------------------------------------------------------------------
export function Magnetic({ children, strength = 0.35, range = 40, className = "" }: { children: React.ReactNode; strength?: number; range?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const x = useSpring(0, { stiffness: 260, damping: 18 });
  const y = useSpring(0, { stiffness: 260, damping: 18 });
  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const near = Math.abs(dx) < r.width / 2 + range && Math.abs(dy) < r.height / 2 + range;
      x.set(near ? dx * strength : 0);
      y.set(near ? dy * strength : 0);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [reduce, range, strength, x, y]);
  return (
    <motion.div ref={ref} style={{ x, y }} className={className}>
      {children}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------------------
// Rubber band: scrolling past the start or end of a scroller stretches its content a
// little (with resistance) and springs back on release, instead of stopping dead.
// ---------------------------------------------------------------------------------------
export function useRubberBand(ref: React.RefObject<HTMLElement | null>, axis: "x" | "y" = "y", ready = true): MotionValue<number> {
  const offset = useMotionValue(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    let pull = 0;
    let idle = 0;
    let touchStart: number | null = null;
    const max = 140;
    // Diminishing returns: the further you pull, the less it moves.
    let spring: { stop: () => void } | null = null;
    const show = () => {
      spring?.stop();
      offset.set(Math.sign(pull) * max * (1 - Math.exp(-Math.abs(pull) / (max * 1.6))));
    };
    const release = () => {
      pull = 0;
      spring = animate(offset, 0, { type: "spring", stiffness: 380, damping: 28 });
    };
    const atStart = () => (axis === "y" ? el.scrollTop <= 0 : el.scrollLeft <= 0);
    const atEnd = () =>
      axis === "y" ? el.scrollTop + el.clientHeight >= el.scrollHeight - 1 : el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    const wheel = (e: WheelEvent) => {
      const d = axis === "y" ? e.deltaY : e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (!d) return;
      if (pull === 0 && !((d < 0 && atStart()) || (d > 0 && atEnd()))) return;
      const before = pull;
      pull -= d;
      // Scrolling back the other way first undoes the stretch, then scrolls normally.
      if (before !== 0 && Math.sign(pull) !== Math.sign(before)) pull = 0;
      show();
      window.clearTimeout(idle);
      idle = window.setTimeout(release, 140);
    };
    const point = (e: TouchEvent) => (axis === "y" ? e.touches[0].clientY : e.touches[0].clientX);
    const tStart = (e: TouchEvent) => {
      touchStart = point(e);
    };
    const tMove = (e: TouchEvent) => {
      if (touchStart == null || document.body.dataset.dragging) return;
      const d = point(e) - touchStart;
      if ((d > 0 && atStart()) || (d < 0 && atEnd())) {
        pull = d;
        show();
        if (e.cancelable) e.preventDefault();
      } else {
        touchStart = point(e);
        if (pull) release();
      }
    };
    const tEnd = () => {
      touchStart = null;
      if (pull) release();
    };
    el.addEventListener("wheel", wheel, { passive: true });
    el.addEventListener("touchstart", tStart, { passive: true });
    el.addEventListener("touchmove", tMove, { passive: false });
    el.addEventListener("touchend", tEnd);
    el.addEventListener("touchcancel", tEnd);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchstart", tStart);
      el.removeEventListener("touchmove", tMove);
      el.removeEventListener("touchend", tEnd);
      el.removeEventListener("touchcancel", tEnd);
      window.clearTimeout(idle);
    };
  }, [ref, axis, offset, reduce, ready]);
  return offset;
}

// ---------------------------------------------------------------------------------------
// Origin-aware menus: a menu grows out of the thing that opened it. Given where the menu
// was placed and the point that opened it, this gives the transform-origin to scale from.
// ---------------------------------------------------------------------------------------
export function originFrom(anchor: { x: number; y: number }, box: { left: number; top: number; width: number; height: number }) {
  const ox = Math.max(0, Math.min(box.width, anchor.x - box.left));
  const oy = Math.max(0, Math.min(box.height, anchor.y - box.top));
  return `${ox}px ${oy}px`;
}

/** Placement for a small menu opened from a point: below it (or above, near the bottom), kept on screen, growing out of it. */
export function placeMenu(anchor: { x: number; y: number }, w: number, h: number): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(12, Math.min(anchor.x - w / 2, vw - w - 12));
  const top = anchor.y + 8 + h < vh - 12 ? anchor.y + 8 : Math.max(12, anchor.y - 8 - h);
  return { left, top, transformOrigin: originFrom(anchor, { left, top, width: w, height: h }) };
}
