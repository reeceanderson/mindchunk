"use client";

import { useEffect, useRef, useState } from "react";

const HOLD_MS = 700;

type Props = {
  onComplete: () => void;
  /** A press let go too early, e.g. to say "hold to finish". */
  onShortPress?: () => void;
  className?: string;
  style?: React.CSSProperties;
  /** Colour of the fill that sweeps across while held. */
  fill?: string;
  buttonRef?: React.Ref<HTMLButtonElement>;
  label?: string;
  children: React.ReactNode;
};

/**
 * A button you press and hold: a fill sweeps across it from left to right, and the
 * action runs when it reaches the end. Letting go early drains it. Works with a
 * pointer, a finger, and Enter or Space.
 */
export default function HoldButton({ onComplete, onShortPress, className = "", style, fill = "rgba(244, 244, 241, 0.28)", buttonRef, label, children }: Props) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(false);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const start = () => {
    if (holding) return;
    done.current = false;
    setHolding(true);
    timer.current = setTimeout(() => {
      done.current = true;
      setHolding(false);
      navigator.vibrate?.(12);
      onComplete();
    }, HOLD_MS);
  };
  const stop = () => {
    if (!holding) return;
    if (timer.current) clearTimeout(timer.current);
    setHolding(false);
    if (!done.current) onShortPress?.();
  };

  return (
    <button
      ref={buttonRef}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && stop()}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative isolate touch-none select-none overflow-hidden [-webkit-touch-callout:none] ${className}`}
      style={style}
    >
      <span
        aria-hidden
        className="absolute inset-0 -z-10 origin-left"
        style={{
          background: fill,
          transform: `scaleX(${holding ? 1 : 0})`,
          transition: holding ? `transform ${HOLD_MS}ms linear` : "transform 220ms ease-out",
        }}
      />
      {children}
    </button>
  );
}
