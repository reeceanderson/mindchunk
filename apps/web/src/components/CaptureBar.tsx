"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Bell, Link2, ListChecks, Loader2 } from "lucide-react";
import { findWhen } from "@/lib/dates";
import { firstUrlClient } from "./text";
import { formatWhen } from "./kinds";
import { useNow } from "./useNow";

const EXAMPLES = [
  "Call the dentist tomorrow at 9am",
  "Groceries: oat milk, limes, coffee beans",
  "Idea: a podcast about forgotten inventions",
  "https://… read this later",
  "Sam's birthday is March 14, loves jazz",
  "Remind me in 20 minutes to check the oven",
];

type Props = {
  onCapture: (text: string) => Promise<void>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
};

export default function CaptureBar({ onCapture, inputRef }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [example, setExample] = useState(0);
  const [comets, setComets] = useState<{ id: number; text: string }[]>([]);
  const barRef = useRef<HTMLDivElement>(null);
  const now = useNow();

  useEffect(() => {
    const t = setInterval(() => setExample((e) => (e + 1) % EXAMPLES.length), 3800);
    return () => clearInterval(t);
  }, []);

  // Grow with the text, up to a limit.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text, inputRef]);

  // Live hints: what the capture will probably become, before the AI even sees it.
  const hint = useMemo(() => {
    const t = text.trim();
    if (t.length < 4) return null;
    const lines = t.split("\n").filter((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
    if (lines.length >= 2) return { icon: ListChecks, label: `List · ${lines.length} items`, color: "#a78bfa" };
    if (firstUrlClient(t)) return { icon: Link2, label: "Link · will fetch a preview", color: "#f472b6" };
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const when = findWhen(t, tz);
      if (when?.date && when.date.getTime() > now - 60_000) {
        return { icon: Bell, label: `Reminder · ${formatWhen(when.date.toISOString())}`, color: "#fbbf24", phrase: when.phrase };
      }
    } catch {}
    return null;
  }, [text, now]);

  async function submit() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    const id = Date.now();
    setComets((c) => [...c, { id, text: value }]);
    setText("");
    try {
      await onCapture(value);
    } catch (err) {
      setText(value);
      setError((err as Error).message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-6 max-md:bg-gradient-to-t max-md:from-ink-950 max-md:from-60% max-md:to-transparent max-md:px-3 max-md:pb-[calc(env(safe-area-inset-bottom)+12px)] max-md:pt-8">
      {/* The capture flies up into the map as it's sent. */}
      <AnimatePresence>
        {comets.map((c) => (
          <motion.div
            key={c.id}
            initial={{ y: 0, opacity: 1, scale: 1 }}
            animate={{ y: -(typeof window === "undefined" ? 400 : window.innerHeight * 0.45), opacity: [1, 1, 0], scale: [1, 0.7, 0.2] }}
            transition={{ duration: 0.9, ease: [0.5, 0, 0.2, 1] }}
            onAnimationComplete={() => setComets((cs) => cs.filter((x) => x.id !== c.id))}
            className="absolute bottom-10 max-w-sm truncate rounded-full bg-accent px-4 py-2 text-sm text-white shadow-[0_0_40px] shadow-accent"
          >
            {c.text}
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="pointer-events-auto w-full max-w-2xl">
        <AnimatePresence>
          {(hint || error) && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 400, damping: 30 }}
              className="mb-2 flex justify-center"
            >
              {error ? (
                <span className="rounded-full border border-rose-400/30 bg-rose-500/10 px-3 py-1 text-xs text-rose-200">{error}</span>
              ) : hint ? (
                <motion.span
                  key={hint.label}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs"
                  style={{ color: hint.color, borderColor: `${hint.color}44`, background: `${hint.color}14` }}
                >
                  <hint.icon className="size-3.5" />
                  {hint.label}
                </motion.span>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          ref={barRef}
          layout
          className="glass group relative flex items-end gap-2 rounded-[22px] p-2 pl-5 max-md:rounded-[26px] max-md:bg-ink-800! max-md:pl-4 shadow-2xl shadow-black/50 transition-shadow focus-within:shadow-[0_0_0_4px_rgba(139,123,255,0.12),0_25px_50px_-12px_rgba(0,0,0,0.6)]"
        >
          <div className="relative flex-1 py-2.5">
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
                if (e.key === "Escape") inputRef.current?.blur();
              }}
              className="block w-full resize-none bg-transparent text-[15px] leading-6 outline-none"
              aria-label="Capture a thought"
            />
            {!text && (
              <div className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-[15px] text-ink-400">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={example}
                    initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
                    transition={{ duration: 0.35 }}
                    className="truncate"
                  >
                    {EXAMPLES[example]}
                  </motion.span>
                </AnimatePresence>
              </div>
            )}
          </div>
          <kbd className="mb-3 hidden rounded-md border border-ink-700 px-1.5 py-0.5 font-mono text-[10px] text-ink-400 md:block">⌘K</kbd>
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={submit}
            disabled={!text.trim() || busy}
            className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent max-md:size-11 max-md:rounded-full text-white transition enabled:hover:brightness-110 disabled:bg-ink-700 disabled:text-ink-400"
            aria-label="Save"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
          </motion.button>
        </motion.div>
      </div>
    </div>
  );
}
