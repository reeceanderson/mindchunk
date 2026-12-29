"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CalendarDays, Check, ChevronRight, Copy, CornerUpLeft, Pencil, Plus, RefreshCw, Repeat as RepeatIcon, Sparkles, Trash2, Undo2, X } from "lucide-react";
import type { Chunk, ChunkLink } from "./useChunks";
import { copyText } from "./ContextMenu";
import { formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";
import { useNow } from "./useNow";
import { cleanTag, groupTagsOf, leaveGroupTags, withFront } from "./groups";
import { useIsPhone } from "./useIsPhone";
import Sheet from "./Sheet";
import HoldButton from "./HoldButton";
import RepeatPicker, { repeatPatch } from "./RepeatPicker";
import LinkPreview, { CardPictures } from "./LinkPreview";
import Lightbox from "./Lightbox";
import { imageUrl } from "./images";
import SubtaskList, { ParentLine, progressOf, subtasksOf } from "./Subtasks";

export type ActionsTarget = { id: string; x: number; y: number; nonce: number };

type Props = {
  target: ActionsTarget | null;
  chunks: Chunk[];
  links: ChunkLink[];
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<Chunk> & { resort?: boolean }) => Promise<unknown>;
  onDescribe: (id: string) => Promise<unknown>;
  onDelete: (id: string) => void;
  onOpen: (id: string) => void;
  /** Show another capture in this same card (a connected one). */
  onShow: (id: string) => void;
  /** Ticks a subtask off (or back on). */
  onDone: (id: string, done: boolean) => void;
  onToast: (text: string) => void;
  /** Days a done capture waits in the archive. */
  archiveDays: number;
};

/**
 * A capture's own little home page: what it is, the AI's take on it, its time, link,
 * checklist and connections, with everything you can do to it underneath.
 * A bottom sheet on phones, a popover at the pointer on bigger screens.
 */
export default function CardActions(p: Props) {
  const phone = useIsPhone();
  const chunk = p.target ? p.chunks.find((c) => c.id === p.target!.id) : undefined;
  return (
    <AnimatePresence>
      {p.target && chunk &&
        (phone ? (
          <Sheet key={p.target.nonce} label={`Actions for ${chunk.title ?? chunk.raw}`} onClose={p.onClose}>
            <Body key={chunk.id} {...p} chunk={chunk} phone />
          </Sheet>
        ) : (
          <Popover key={p.target.nonce} id={chunk.id} x={p.target.x} y={p.target.y} onClose={p.onClose} label={`Actions for ${chunk.title ?? chunk.raw}`}>
            <Body key={chunk.id} {...p} chunk={chunk} phone={false} />
          </Popover>
        ))}
    </AnimatePresence>
  );
}

/** Space kept between the card and the window's edges. */
const MARGIN = 12;

function Popover({ id, x, y, onClose, label, children }: { id: string; x: number; y: number; onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  // Keep the whole card on screen: it opens at (x, y), and moves left or up as far as
  // it must to fit, again whenever it grows (a description arrives, a section opens)
  // or the window changes size. Taller than the window, it scrolls inside.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      // offset sizes ignore the opening scale animation.
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = Math.max(MARGIN, Math.min(x, vw - w - MARGIN));
      const top = Math.max(MARGIN, Math.min(y, vh - h - MARGIN));
      setPos((p) => (p.left === left && p.top === top ? p : { left, top }));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [x, y, id]);

  useEffect(() => {
    // A click in the picture viewer (opened from this card) isn't a click away from it.
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.("[data-lightbox]") && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-label={label}
      // Grows out of the spot you clicked, wherever the card ends up fitting on screen (origin-aware).
      initial={{ opacity: 0, scale: 0.82, filter: "blur(8px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.9, filter: "blur(6px)", transition: { duration: 0.16 } }}
      transition={{ type: "spring", stiffness: 460, damping: 32 }}
      style={{
        left: pos.left,
        top: pos.top,
        transformOrigin: `${Math.max(0, x - pos.left)}px ${Math.max(0, y - pos.top)}px`,
        transition: "left 180ms ease-out, top 180ms ease-out",
      }}
      className="glass-menu fixed z-50 flex max-h-[calc(100dvh-24px)] w-[340px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[22px]"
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
  const needed = chunk.description === null && chunk.status === "ready" && !failed;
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

function Body({ chunk, chunks, links, archiveDays, onClose, onUpdate, onDescribe, onDelete, onOpen, onShow, onDone, onToast, phone }: Props & { chunk: Chunk; phone: boolean }) {
  const parent = chunk.parent_id ? chunks.find((c) => c.id === chunk.parent_id) : undefined;
  const subtasks = subtasksOf(chunks, chunk.id);
  const meta = kindMeta(chunk.kind);
  const now = useNow();
  const groups = useMemo(() => groupTagsOf(chunks), [chunks]);
  const current = chunk.tags[0] && groups.has(chunk.tags[0]) ? chunk.tags[0] : null;
  const [moving, setMoving] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [armed, setArmed] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const pictures = chunk.images.map(imageUrl);

  useEffect(() => {
    if (!phone) firstRef.current?.focus();
  }, [phone]);

  const related = useMemo(() => {
    const byId = new Map(chunks.map((c) => [c.id, c]));
    return links
      .filter((l) => l.a === chunk.id || l.b === chunk.id)
      .map((l) => byId.get(l.a === chunk.id ? l.b : l.a))
      .filter((c): c is Chunk => Boolean(c))
      .slice(0, 4);
  }, [links, chunks, chunk.id]);

  const save = (patch: Partial<Chunk> & { resort?: boolean }) => onUpdate(chunk.id, patch).catch(() => onToast("Couldn't save that"));
  const done = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const list = [...groups.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ t, n })).slice(0, 8);
  if (current && !list.some((g) => g.t === current)) list.unshift({ t: current, n: groups.get(current)! });
  list.sort((a, b) => (a.t === current ? -1 : b.t === current ? 1 : 0));

  const due = chunk.due_at ? new Date(chunk.due_at) : null;
  const canRepeat = Boolean(due) || ["reminder", "task", "event"].includes(chunk.kind);
  const overdue = due && !chunk.done && due.getTime() < now;
  const shown = chunk.items.slice(0, 8);
  const ticked = chunk.items.filter((i) => i.done).length;

  const text = phone ? "text-[15px]" : "text-[13px]";
  const label = "mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-ink-400";
  const tool = `flex flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-ink-300 transition hover:bg-white/[0.06] hover:text-ink-100 active:scale-[0.96] ${phone ? "h-14" : "h-12"}`;
  const row = `flex w-full items-center gap-3 px-3 text-left text-ink-100 transition hover:bg-white/[0.04] ${phone ? "h-12 text-[15px]" : "h-9 text-[13px]"}`;

  return (
    <div className={`scroll-thin flex min-h-0 flex-col overflow-y-auto ${phone ? "pb-[calc(env(safe-area-inset-bottom)+16px)]" : ""}`}>
      <Lightbox urls={pictures} start={viewing} onClose={() => setViewing(null)} />
      <header
        className={`px-4 pb-3 ${phone ? "pt-1" : "pt-4"}`}
        style={{ background: `linear-gradient(180deg, ${meta.color}14, transparent)` }}
      >
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="flex items-center gap-1 rounded-full px-2 py-0.5 uppercase tracking-wider" style={{ color: meta.color, background: `${meta.color}1a` }}>
            <meta.icon className="size-3" />
            {meta.label}
          </span>
          {current && (
            <span className="rounded-full px-2 py-0.5" style={{ color: tagColor(current), background: tagColor(current, 0.12) }}>
              #{current}
            </span>
          )}
          <span className="ml-auto text-ink-400">
            {relativeTime(chunk.created_at, now)} · via {chunk.source}
          </span>
        </div>
        {parent && (
          <div className="mt-2">
            <ParentLine parent={parent} onOpen={(id) => onShow(id)} />
          </div>
        )}
        <h2 className={`mt-2 font-semibold leading-snug ${phone ? "text-xl" : "text-[17px]"} ${chunk.done ? "text-ink-400 line-through" : ""}`}>{chunk.title ?? chunk.raw}</h2>
        <Description chunk={chunk} onDescribe={onDescribe} phone={phone} />
      </header>

      <div className={`flex flex-col gap-4 px-3 ${phone ? "pb-2" : "pb-3"}`}>
        {(chunk.images.length > 0 || chunk.url) && (
          <div className="flex flex-col gap-2 px-1">
            <CardPictures images={chunk.images} onView={setViewing} strip />
            {chunk.url && <LinkPreview chunk={chunk} size={phone ? "lg" : "md"} />}
          </div>
        )}
        {subtasks.length > 0 && (
          <div>
            <div className={label}>
              Subtasks · {progressOf(subtasks).done}/{subtasks.length}
            </div>
            <div className="rounded-2xl bg-ink-800/80 px-2.5 py-2">
              <SubtaskList subtasks={subtasks} onToggle={onDone} onOpen={(id) => onShow(id)} max={8} size={phone ? "lg" : "sm"} />
            </div>
          </div>
        )}
        {/* At a glance: only the facts this capture has. */}
        {(due || canRepeat) && (
          <div className="overflow-hidden rounded-2xl bg-ink-800/80 [&>*+*]:border-t [&>*+*]:border-ink-700/70">
            {due && (
              <button onClick={done(() => onOpen(chunk.id))} className={row} title="Change the time">
                {chunk.kind === "event" ? <CalendarDays className="size-4 shrink-0 text-k-event" /> : <Bell className="size-4 shrink-0 text-k-reminder" />}
                <span className="min-w-0 flex-1 truncate">
                  {chunk.all_day ? `${due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · all day` : formatWhen(chunk.due_at!)}
                  {chunk.ends_at && !chunk.all_day && ` – ${new Date(chunk.ends_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`}
                </span>
                {chunk.repeat && <RepeatIcon className="size-3.5 shrink-0 text-accent" aria-label={`Repeats ${chunk.repeat}`} />}
                <span className={`shrink-0 text-xs ${overdue ? "text-rose-300" : "text-ink-400"}`}>
                  {chunk.done ? "done" : overdue ? "overdue" : relativeTime(chunk.due_at!, now)}
                </span>
              </button>
            )}
            {canRepeat && (
              <div className="px-2 py-1.5">
                <RepeatPicker
                  value={chunk.repeat}
                  phone={phone}
                  onChange={(r) => {
                    save(repeatPatch(chunk, r));
                    onToast(r ? (chunk.due_at ? `Repeats ${r}` : `Repeats ${r}, starting at 9:00`) : "Doesn't repeat any more");
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-1 rounded-2xl bg-ink-800/80 p-1">
          {chunk.done ? (
            <button ref={firstRef} onClick={done(() => (save({ done: false }), onToast("Restored")))} className={tool}>
              <Undo2 className="size-[18px]" />
              Undo
            </button>
          ) : (
            // Press and hold, so a stray tap never finishes (and archives) something.
            <HoldButton
              buttonRef={firstRef}
              label="Done (press and hold)"
              onShortPress={() => onToast("Press and hold to mark done")}
              onComplete={done(() =>
                chunk.repeat
                  ? onUpdate(chunk.id, { done: true })
                      .then((c) => (c as Chunk).due_at && onToast(`Done · next ${formatWhen((c as Chunk).due_at!)}`))
                      .catch(() => onToast("Couldn't save that"))
                  : (save({ done: true }), onToast(`Done · in the archive for ${archiveDays} days`)),
              )}
              className={tool}
              style={{ color: "#34d399" }}
            >
              <Check className="size-[18px]" />
              Done
            </HoldButton>
          )}
          <button onClick={done(() => onOpen(chunk.id))} className={tool}>
            <Pencil className="size-[18px]" />
            Edit
          </button>
          <button onClick={done(() => copyText(chunk.raw).then((ok) => onToast(ok ? "Copied" : "Couldn't copy")))} className={tool}>
            <Copy className="size-[18px]" />
            Copy
          </button>
          <button onClick={done(() => save({ resort: true }))} className={tool}>
            <RefreshCw className="size-[18px]" />
            Re-sort
          </button>
          <button
            onClick={() => {
              if (!armed) return setArmed(true);
              onDelete(chunk.id);
              onToast("Deleted");
              onClose();
            }}
            className={`${tool} ${armed ? "bg-rose-500/20 !text-rose-100" : "!text-rose-300"}`}
          >
            <Trash2 className="size-[18px]" />
            {armed ? "Sure?" : "Delete"}
          </button>
        </div>

        {chunk.items.length > 0 && (
          <section>
            <h3 className={label}>
              Checklist · {ticked}/{chunk.items.length}
            </h3>
            <ul className="overflow-hidden rounded-2xl bg-ink-800/80 py-1">
              {shown.map((it, i) => (
                <li key={i}>
                  <button
                    role="checkbox"
                    aria-checked={it.done}
                    onClick={() => save({ items: chunk.items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
                    className={`flex w-full items-center gap-2.5 px-3 text-left transition hover:bg-white/[0.04] ${phone ? "min-h-11" : "min-h-8"} ${text}`}
                  >
                    <span className={`grid shrink-0 place-items-center rounded-md border transition ${phone ? "size-5" : "size-4"} ${it.done ? "border-k-task bg-k-task text-ink-950" : "border-ink-600"}`}>
                      {it.done && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className={it.done ? "text-ink-400 line-through" : "text-ink-200"}>{it.text}</span>
                  </button>
                </li>
              ))}
              {chunk.items.length > shown.length && (
                <li>
                  <button onClick={done(() => onOpen(chunk.id))} className="w-full px-3 py-1.5 text-left text-xs text-ink-400 hover:text-ink-100">
                    +{chunk.items.length - shown.length} more…
                  </button>
                </li>
              )}
            </ul>
          </section>
        )}

        {related.length > 0 && (
          <section>
            <h3 className={label}>Connected</h3>
            <div className="flex flex-col gap-1">
              {related.map((r) => {
                const m = kindMeta(r.kind);
                return (
                  <button key={r.id} onClick={() => onShow(r.id)} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.05] ${text}`}>
                    <m.icon className="size-3.5 shrink-0" style={{ color: m.color }} />
                    <span className="min-w-0 flex-1 truncate text-ink-200">{r.title ?? r.raw}</span>
                    <ChevronRight className="size-3.5 shrink-0 text-ink-600" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Group and tags */}
        <section>
          <button onClick={() => setMoving(!moving)} aria-expanded={moving} className={`flex w-full items-center gap-2 rounded-2xl bg-ink-800/80 px-3 text-left transition hover:bg-ink-700/70 ${phone ? "h-12 text-[15px]" : "h-10 text-[13px]"}`}>
            <span className="text-ink-400">Group</span>
            <span className="min-w-0 flex-1 truncate" style={{ color: current ? tagColor(current) : undefined }}>
              {current ? `#${current}` : "None"}
            </span>
            <span className="text-xs text-ink-400">Move</span>
            <ChevronRight className={`size-4 text-ink-400 transition-transform ${moving ? "rotate-90" : ""}`} />
          </button>
          <AnimatePresence initial={false}>
            {moving && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="mt-1.5 overflow-hidden rounded-2xl bg-ink-800/80 [&>*+*]:border-t [&>*+*]:border-ink-700/70">
                  {list
                    .filter(({ t }) => t !== current)
                    .map(({ t, n }) => (
                      <button
                        key={t}
                        onClick={done(() => {
                          save({ tags: withFront(chunk.tags, t) });
                          onToast(`Moved to #${t}`);
                        })}
                        className={row}
                      >
                        <span className="size-2 shrink-0 rounded-full" style={{ background: tagColor(t) }} />
                        <span className="flex-1 truncate">#{t}</span>
                        <span className="text-xs text-ink-400">{n}</span>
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
                      className={`flex items-center gap-2 px-3 ${phone ? "h-14" : "h-11"}`}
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
              </motion.div>
            )}
          </AnimatePresence>
          {chunk.tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 px-1">
              {chunk.tags.map((t) => (
                <button
                  key={t}
                  onClick={() => save({ tags: chunk.tags.filter((x) => x !== t) })}
                  aria-label={`Remove tag ${t}`}
                  className={`group flex items-center gap-1 rounded-full border px-2.5 transition hover:brightness-125 ${phone ? "h-9 text-sm" : "h-7 text-xs"}`}
                  style={{ color: tagColor(t), borderColor: tagColor(t, 0.35), background: tagColor(t, 0.08) }}
                >
                  #{t}
                  <X className="size-3 opacity-50 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
