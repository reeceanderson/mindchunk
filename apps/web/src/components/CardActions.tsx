"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, CornerUpLeft, Pencil, Plus, RefreshCw, Sparkles, Trash2, Undo2, X } from "lucide-react";
import type { Chunk } from "./useChunks";
import { copyText } from "./ContextMenu";
import { kindMeta, tagColor } from "./kinds";
import { cleanTag, groupTagsOf, leaveGroupTags, withFront } from "./groups";
import { useIsPhone } from "./useIsPhone";
import Sheet from "./Sheet";

export type ActionsTarget = { id: string; x: number; y: number; nonce: number };

type Props = {
  target: ActionsTarget | null;
  chunks: Chunk[];
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<Chunk> & { resort?: boolean }) => Promise<unknown>;
  onDescribe: (id: string) => Promise<unknown>;
  onDelete: (id: string) => void;
  onOpen: (id: string) => void;
  onToast: (text: string) => void;
};

/**
 * Everything you can do to one capture: a bottom sheet on phones, a popover at the
 * pointer (or the ⋯ button) on bigger screens. Opened by ⋯, right-click or long-press.
 */
export default function CardActions(p: Props) {
  const phone = useIsPhone();
  const chunk = p.target ? p.chunks.find((c) => c.id === p.target!.id) : undefined;
  return (
    <AnimatePresence>
      {p.target && chunk &&
        (phone ? (
          <Sheet key={p.target.nonce} label={`Actions for ${chunk.title ?? chunk.raw}`} onClose={p.onClose}>
            <Body {...p} chunk={chunk} phone />
          </Sheet>
        ) : (
          <Popover key={p.target.nonce} x={p.target.x} y={p.target.y} onClose={p.onClose} label={`Actions for ${chunk.title ?? chunk.raw}`}>
            <Body {...p} chunk={chunk} phone={false} />
          </Popover>
        ))}
    </AnimatePresence>
  );
}

function Popover({ x, y, onClose, label, children }: { x: number; y: number; onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  // Keep it on screen once its real size is known.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(12, Math.min(x, window.innerWidth - r.width - 12)), top: Math.max(12, Math.min(y, window.innerHeight - r.height - 12)) });
  }, [x, y]);

  useEffect(() => {
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-label={label}
      initial={{ opacity: 0, scale: 0.96, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 500, damping: 34 }}
      style={{ left: pos.left, top: pos.top, transformOrigin: "top left" }}
      className="glass fixed z-50 flex max-h-[calc(100vh-24px)] w-[300px] flex-col rounded-2xl border border-white/10 !bg-ink-850/[0.97] shadow-2xl shadow-black/50"
    >
      {children}
    </motion.div>
  );
}

// Captures the AI couldn't describe this session, so the card doesn't keep asking.
const undescribable = new Set<string>();

/** The AI's description of the idea behind a capture, written on first open if it has none. */
function Description({ chunk, onDescribe, phone }: { chunk: Chunk; onDescribe: (id: string) => Promise<unknown>; phone: boolean }) {
  const [failed, setFailed] = useState(() => undescribable.has(`${chunk.id}:${chunk.raw}`));
  const needed = !chunk.description && chunk.status === "ready" && !failed;
  useEffect(() => {
    if (!needed) return;
    const key = `${chunk.id}:${chunk.raw}`;
    onDescribe(chunk.id).catch(() => {
      undescribable.add(key);
      setFailed(true);
    });
  }, [needed, chunk.id, chunk.raw, onDescribe]);

  const size = phone ? "text-[15px]" : "text-[13px]";
  if (chunk.description)
    return (
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`mt-1.5 leading-snug text-ink-300 ${size}`}>
        {chunk.description}
      </motion.p>
    );
  if (chunk.status === "processing" || needed)
    return (
      <p className={`mt-1.5 flex items-center gap-1.5 text-ink-400 ${size}`}>
        <Sparkles className="size-3.5 animate-pulse text-accent" />
        <span className="shimmer-text">Writing a description…</span>
      </p>
    );
  return null;
}

function Body({ chunk, chunks, onClose, onUpdate, onDescribe, onDelete, onOpen, onToast, phone }: Props & { chunk: Chunk; phone: boolean }) {
  const meta = kindMeta(chunk.kind);
  const groups = useMemo(() => groupTagsOf(chunks), [chunks]);
  const current = chunk.tags[0] && groups.has(chunk.tags[0]) ? chunk.tags[0] : null;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [armed, setArmed] = useState(false);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!phone) firstRef.current?.focus();
  }, [phone]);

  const save = (patch: Partial<Chunk> & { resort?: boolean }) => onUpdate(chunk.id, patch).catch(() => onToast("Couldn't save that"));
  const done = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const list = [...groups.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ t, n })).slice(0, 8);
  if (current && !list.some((g) => g.t === current)) list.unshift({ t: current, n: groups.get(current)! });
  list.sort((a, b) => (a.t === current ? -1 : b.t === current ? 1 : 0));

  const tile = `flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-ink-800 text-xs text-ink-200 transition hover:bg-ink-700 active:scale-[0.97] ${phone ? "h-[68px]" : "h-16"}`;
  const row = `flex w-full items-center gap-3 px-3.5 text-left text-ink-100 transition hover:bg-white/[0.04] ${phone ? "h-12 text-[15px]" : "h-10 text-sm"}`;

  return (
    <div className={`scroll-thin flex min-h-0 flex-col gap-4 overflow-y-auto ${phone ? "px-4 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-1" : "p-3"}`}>
      <div className="px-1">
        <div className="text-[11px] uppercase tracking-wider" style={{ color: meta.color }}>
          {meta.label}
        </div>
        <div className={`line-clamp-2 font-semibold leading-snug ${phone ? "text-lg" : "text-[15px]"}`}>{chunk.title ?? chunk.raw}</div>
        <Description chunk={chunk} onDescribe={onDescribe} phone={phone} />
      </div>

      <div className="grid grid-cols-4 gap-2">
        <button ref={firstRef} onClick={done(() => save({ done: !chunk.done }))} className={tile} style={{ color: chunk.done ? undefined : "#34d399" }}>
          {chunk.done ? <Undo2 className="size-5" /> : <Check className="size-5" />}
          {chunk.done ? "Not done" : "Done"}
        </button>
        <button
          onClick={done(() => copyText(chunk.raw).then((ok) => onToast(ok ? "Copied" : "Couldn't copy")))}
          className={tile}
        >
          <Copy className="size-5" />
          Copy
        </button>
        <button onClick={done(() => save({ resort: true }))} className={tile}>
          <RefreshCw className="size-5" />
          Re-sort
        </button>
        <button onClick={done(() => onOpen(chunk.id))} className={tile}>
          <Pencil className="size-5" />
          Edit
        </button>
      </div>

      <section>
        <h3 className="mb-2 px-1 text-xs font-medium text-ink-400">Move to group</h3>
        <div className="overflow-hidden rounded-2xl bg-ink-800 [&>*+*]:border-t [&>*+*]:border-ink-700/70">
          {list.map(({ t, n }) => (
            <button
              key={t}
              disabled={t === current}
              onClick={done(() => {
                save({ tags: withFront(chunk.tags, t) });
                onToast(`Moved to #${t}`);
              })}
              className={`${row} disabled:cursor-default`}
              style={t === current ? { background: tagColor(t, 0.1) } : undefined}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ background: tagColor(t) }} />
              <span className="flex-1 truncate">#{t}</span>
              <span className="text-xs" style={{ color: t === current ? tagColor(t) : "#9aa1ba" }}>
                {t === current ? "Current" : n}
              </span>
            </button>
          ))}
          {naming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const t = cleanTag(name);
                if (!t) return;
                save({ tags: withFront(chunk.tags, t) });
                onToast(`Moved to new group #${t}`);
                onClose();
              }}
              className={`flex items-center gap-2 px-3.5 ${phone ? "h-14" : "h-11"}`}
            >
              <span className="text-ink-400">#</span>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="group name"
                aria-label="New group name"
                className="min-w-0 flex-1 bg-transparent text-ink-100 outline-none placeholder:text-ink-600"
              />
              <button type="submit" disabled={!cleanTag(name)} className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-medium text-ink-950 disabled:opacity-40">
                Create
              </button>
            </form>
          ) : (
            <button onClick={() => setNaming(true)} className={`${row} text-ink-300`}>
              <Plus className="size-4 shrink-0" />
              New group…
            </button>
          )}
          {current && (
            <button
              onClick={done(() => {
                save({ tags: leaveGroupTags(chunk, groups) });
                onToast(`Took it out of #${current}`);
              })}
              className={`${row} text-ink-300`}
            >
              <CornerUpLeft className="size-4 shrink-0" />
              Take out of #{current}
            </button>
          )}
        </div>
      </section>

      {chunk.tags.length > 0 && (
        <section>
          <h3 className="mb-2 px-1 text-xs font-medium text-ink-400">Tags</h3>
          <div className="flex flex-wrap gap-1.5 px-1">
            {chunk.tags.map((t) => (
              <button
                key={t}
                onClick={() => save({ tags: chunk.tags.filter((x) => x !== t) })}
                aria-label={`Remove tag ${t}`}
                className={`flex items-center gap-1 rounded-full border px-2.5 transition hover:brightness-125 ${phone ? "h-9 text-sm" : "h-7 text-xs"}`}
                style={{ color: tagColor(t), borderColor: tagColor(t, 0.35), background: tagColor(t, 0.08) }}
              >
                #{t}
                <X className="size-3 opacity-60" />
              </button>
            ))}
          </div>
        </section>
      )}

      <button
        onClick={() => {
          if (!armed) return setArmed(true);
          onDelete(chunk.id);
          onToast("Deleted");
          onClose();
        }}
        className={`flex items-center justify-center gap-2 rounded-2xl text-sm font-medium transition ${phone ? "h-12" : "h-10"} ${
          armed ? "bg-rose-500/25 text-rose-100" : "bg-rose-500/10 text-rose-300 hover:bg-rose-500/15"
        }`}
      >
        <Trash2 className="size-4" />
        {armed ? (phone ? "Tap again to delete" : "Click again to delete") : "Delete"}
      </button>
    </div>
  );
}
