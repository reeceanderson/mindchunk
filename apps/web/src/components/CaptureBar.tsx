"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Bell, ImagePlus, Link2, ListChecks, Loader2, X } from "lucide-react";
import { findWhen } from "@/lib/dates";
import { firstUrlClient } from "./text";
import { formatWhen } from "./kinds";
import { useNow } from "./useNow";
import { Magnetic } from "./fx";
import { imageFiles, uploadImage } from "./images";

/** A picture being attached: shown at once from the file, sent once it has uploaded. */
type Pic = { key: number; preview: string; id?: string; error?: string };

const EXAMPLES = [
  "Call the dentist tomorrow at 9am",
  "Groceries: oat milk, limes, coffee beans",
  "Idea: a podcast about forgotten inventions",
  "https://… read this later",
  "Sam's birthday is March 14, loves jazz",
  "Remind me in 20 minutes to check the oven",
];

type Props = {
  onCapture: (text: string, images: string[]) => Promise<void>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
};

export default function CaptureBar({ onCapture, inputRef }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [example, setExample] = useState(0);
  const [comets, setComets] = useState<{ id: number; text: string }[]>([]);
  const [pics, setPics] = useState<Pic[]>([]);
  const [dragging, setDragging] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploading = pics.some((p) => !p.id && !p.error);
  const ready = pics.filter((p) => p.id).map((p) => p.id!);

  function addFiles(files: File[]) {
    if (!files.length) return;
    setError(null);
    const fresh = files.slice(0, Math.max(0, 12 - pics.length)).map((f, i) => ({ key: Date.now() + i, preview: URL.createObjectURL(f), file: f }));
    setPics((ps) => [...ps, ...fresh.map(({ key, preview }) => ({ key, preview }))]);
    for (const f of fresh) {
      uploadImage(f.file).then(
        (id) => setPics((ps) => ps.map((p) => (p.key === f.key ? { ...p, id } : p))),
        (err: Error) => setPics((ps) => ps.map((p) => (p.key === f.key ? { ...p, error: err.message } : p))),
      );
    }
    inputRef.current?.focus();
  }

  function removePic(key: number) {
    setPics((ps) => {
      const p = ps.find((x) => x.key === key);
      if (p) URL.revokeObjectURL(p.preview);
      return ps.filter((x) => x.key !== key);
    });
  }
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
    if ((!value && !ready.length) || busy || uploading) return;
    setBusy(true);
    setError(null);
    const id = Date.now();
    const sent = pics;
    setComets((c) => [...c, { id, text: value || (ready.length > 1 ? `${ready.length} photos` : "Photo") }]);
    setText("");
    setPics([]);
    try {
      await onCapture(value, ready);
      for (const p of sent) URL.revokeObjectURL(p.preview);
    } catch (err) {
      setText(value);
      setPics(sent);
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

        <AnimatePresence>
          {pics.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="scroll-thin mb-2 flex gap-2 overflow-x-auto px-1 pb-1 pt-2"
            >
              {pics.map((p) => (
                <div key={p.key} className="relative shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.preview}
                    alt=""
                    className={`size-16 rounded-xl border object-cover shadow-lg shadow-black/40 ${p.error ? "border-rose-400/60 opacity-50" : "border-white/10"}`}
                    title={p.error}
                  />
                  {!p.id && !p.error && (
                    <span className="absolute inset-0 grid place-items-center rounded-xl bg-black/40">
                      <Loader2 className="size-4 animate-spin text-white" />
                    </span>
                  )}
                  {p.error && <span className="absolute inset-x-0 bottom-0 truncate rounded-b-xl bg-rose-500/80 px-1 text-center text-[10px] text-white">{p.error}</span>}
                  <button
                    onClick={() => removePic(p.key)}
                    className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full border border-white/10 bg-ink-800 text-ink-200 shadow transition hover:bg-ink-700 hover:text-white"
                    aria-label="Remove picture"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          ref={barRef}
          layout
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setDragging(false);
            addFiles(imageFiles(e.dataTransfer.files));
          }}
          className={`glass-strong group relative flex items-end gap-2 rounded-[24px] p-2 pl-2 max-md:rounded-[26px] max-md:bg-ink-800! shadow-2xl ${dragging ? "ring-2 ring-accent/70" : ""} shadow-black/50 transition-shadow focus-within:shadow-[0_0_0_4px_rgba(139,123,255,0.12),0_25px_50px_-12px_rgba(0,0,0,0.6)]`}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(imageFiles(e.target.files));
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="grid size-10 shrink-0 place-items-center rounded-2xl text-ink-400 transition hover:bg-white/[0.06] hover:text-ink-100 max-md:size-11 max-md:rounded-full"
            aria-label="Add a picture"
            title="Add a picture (or paste / drop one)"
          >
            <ImagePlus className="size-[18px]" />
          </button>
          <div className="relative flex-1 py-2.5">
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const files = imageFiles(e.clipboardData.files);
                if (!files.length) return;
                // A copied picture often comes with its address as text too: keep just the picture.
                if (!e.clipboardData.getData("text/plain")) e.preventDefault();
                addFiles(files);
              }}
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
          {/* The send button leans toward the pointer as it nears (Fitts's law: a bigger effective target). */}
          <Magnetic strength={0.3} range={36} className="shrink-0">
            <motion.button
              whileTap={{ scale: 0.88 }}
              onClick={submit}
              disabled={(!text.trim() && !ready.length) || busy || uploading}
              className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-b from-[#a397ff] to-accent text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_24px_-8px_rgba(139,123,255,0.9)] transition enabled:hover:brightness-110 disabled:from-ink-700 disabled:to-ink-700 disabled:text-ink-400 disabled:shadow-none max-md:rounded-full"
              aria-label="Save"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-[18px]" />}
            </motion.button>
          </Magnetic>
        </motion.div>
      </div>
    </div>
  );
}
