"use client";

/**
 * Motion and surface effects for the glass look, adapted from open component libraries:
 * the ambient background from Animate UI's Bubble background, the border beam from
 * Vengeance UI, the shimmering text from Forge UI, the sliding glass pill from Forge UI's
 * animated tabs and UI Lora's Apple glass nav, and the magnetic pull from Animate UI.
 * Each is trimmed to what this app needs and coloured to match it.
 */

import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useSpring, type MotionValue } from "motion/react";

// ---------------------------------------------------------------------------------------
// Ambient background (after Animate UI's Bubble background): slow drifting colour fields
// behind the glass, plus one that follows the pointer, so surfaces have something to blur.
// ---------------------------------------------------------------------------------------
export function AmbientBackground() {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 40, damping: 20 });
  const sy = useSpring(y, { stiffness: 40, damping: 20 });
  useEffect(() => {
    if (reduce) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        x.set(e.clientX - window.innerWidth / 2);
        y.set(e.clientY - window.innerHeight / 2);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, [reduce, x, y]);
  const loop = (keys: Record<string, number[]>, duration: number) =>
    reduce ? {} : { animate: keys, transition: { duration, ease: "easeInOut" as const, repeat: Infinity } };
  const blob = "absolute rounded-full mix-blend-screen";
  return (
    <>
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden" style={{ filter: "blur(70px) saturate(130%)" }}>
      <motion.div
        className={`${blob} left-[5%] top-[-10%] size-[55vmax]`}
        style={{ background: "radial-gradient(circle, rgba(110,90,255,0.42), transparent 60%)" }}
        {...loop({ x: [-60, 80, -60], y: [-30, 50, -30] }, 34)}
      />
      <motion.div
        className={`${blob} right-[-15%] top-[20%] size-[50vmax]`}
        style={{ background: "radial-gradient(circle, rgba(0,190,255,0.28), transparent 60%)" }}
        {...loop({ x: [40, -70, 40], y: [0, 60, 0] }, 42)}
      />
      <motion.div
        className={`${blob} bottom-[-25%] left-[25%] size-[60vmax]`}
        style={{ background: "radial-gradient(circle, rgba(220,70,255,0.22), transparent 60%)" }}
        {...loop({ x: [-40, 60, -40], y: [20, -40, 20] }, 48)}
      />
      <motion.div
        className={`${blob} left-1/2 top-1/2 size-[36vmax] -translate-x-1/2 -translate-y-1/2`}
        style={{ x: sx, y: sy, background: "radial-gradient(circle, rgba(140,120,255,0.20), transparent 60%)" }}
      />
    </div>
    <div aria-hidden className="grain" />
    </>
  );
}

// ---------------------------------------------------------------------------------------
// Border beam (Vengeance UI): a short gradient that travels round a box's border.
// The keyframes live in globals.css.
// ---------------------------------------------------------------------------------------
export function BorderBeam({ size = 120, duration = 4, from = "#8b7bff", to = "#38d9ff", width = 1.5 }: { size?: number; duration?: number; from?: string; to?: string; width?: number }) {
  return (
    <div
      aria-hidden
      style={{ "--size": size, "--duration": duration, "--border-width": width, "--color-from": from, "--color-to": to } as React.CSSProperties}
      className="border-beam pointer-events-none absolute inset-0 rounded-[inherit]"
    />
  );
}

// ---------------------------------------------------------------------------------------
// Text shimmer (Forge UI): a highlight sweeping across text while something is working.
// ---------------------------------------------------------------------------------------
export function TextShimmer({ children, className = "", duration = 1.6 }: { children: string; className?: string; duration?: number }) {
  return (
    <motion.span
      className={`relative inline-block bg-clip-text text-transparent [background-repeat:no-repeat,padding-box] ${className}`}
      initial={{ backgroundPosition: "105% center" }}
      animate={{ backgroundPosition: "-5% center" }}
      transition={{ repeat: Infinity, duration, ease: "linear" }}
      style={{
        backgroundSize: "250% 100%, auto",
        backgroundImage: `linear-gradient(90deg, #0000 calc(50% - ${children.length * 2}px), #ffffff, #0000 calc(50% + ${children.length * 2}px)), linear-gradient(#7a82a0, #7a82a0)`,
      }}
    >
      {children}
    </motion.span>
  );
}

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
