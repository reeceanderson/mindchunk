"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ExternalLink, Link2, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import type { Chunk, ChunkLink } from "./useChunks";
import { useIsPhone } from "./useIsPhone";
import Sheet from "./Sheet";
import HoldButton from "./HoldButton";
import RepeatPicker, { repeatPatch, repeatText } from "./RepeatPicker";
import { KIND_META, KIND_ORDER, domainOf, formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";

type Props = {
  chunk: Chunk | null;
  chunks: Chunk[];
  links: ChunkLink[];
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<Chunk> & { resort?: boolean }) => Promise<unknown>;
  onDelete: (id: string) => void;
  onConnect: (a: string, b: string, connected: boolean) => void;
  onFocus: (id: string) => void;
};

/** <input type="datetime-local"> wants local "YYYY-MM-DDTHH:mm". */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const at = (date: Date, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
};

/** Start (date + time, or a whole day), an optional end time, and the reminder state. */
function WhenField({ chunk, save }: { chunk: Chunk; save: (patch: Partial<Chunk>) => void }) {
  const start = chunk.due_at ? new Date(chunk.due_at) : null;
  const end = chunk.ends_at ? new Date(chunk.ends_at) : null;
  const input = "h-9 rounded-lg border border-ink-700 bg-ink-900 px-2.5 text-sm text-ink-200 outline-none [color-scheme:dark] focus:border-accent/60";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {chunk.all_day && start ? (
          <input
            type="date"
            value={toDateInput(start)}
            onChange={(e) => e.target.value && save({ due_at: at(new Date(`${e.target.value}T00:00`), "09:00").toISOString() })}
            className={`${input} flex-1`}
          />
        ) : (
          <input
            type="datetime-local"
            value={toLocalInput(chunk.due_at)}
            onChange={(e) => save({ due_at: e.target.value ? new Date(e.target.value).toISOString() : null })}
            className={`${input} flex-1`}
          />
        )}
        {start && (
          <button onClick={() => save({ due_at: null, ends_at: null, all_day: false })} className="text-xs text-ink-400 hover:text-ink-100">
            Clear
          </button>
        )}
      </div>
      {start && (
        <div className="flex items-center gap-3 text-xs text-ink-300">
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={chunk.all_day}
              onChange={(e) => save({ all_day: e.target.checked, due_at: at(start, "09:00").toISOString(), ends_at: null })}
              className="accent-[#8b7bff]"
            />
            All day
          </label>
          {!chunk.all_day && (
            <span className="flex items-center gap-1.5">
              until
              <input
                type="time"
                value={end ? toTimeInput(end) : ""}
                onChange={(e) => {
                  if (!e.target.value) return save({ ends_at: null });
                  let next = at(start, e.target.value);
                  if (next <= start) next = new Date(next.getTime() + 86_400_000);
                  save({ ends_at: next.toISOString() });
                }}
                className={`${input} h-7 px-1.5 text-xs`}
              />
              {end && (
                <button onClick={() => save({ ends_at: null })} className="text-ink-400 hover:text-ink-100" aria-label="Remove end time">
                  <X className="size-3" />
                </button>
              )}
            </span>
          )}
        </div>
      )}
      <RepeatPicker value={chunk.repeat} onChange={(r) => save(repeatPatch(chunk, r))} />
      {start && (
        <p className="text-xs text-ink-400">
          {chunk.all_day ? start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + " · all day" : formatWhen(chunk.due_at!)}
          {" · "}
          {chunk.remind_status === "sent" ? "reminder sent" : relativeTime(chunk.due_at!)}
          {chunk.repeat && ` · repeats ${repeatText(chunk)}`}
        </p>
      )}
    </div>
  );
}

export default function DetailPanel(p: Props) {
  const phone = useIsPhone();
  if (phone) {
    // Phones: a solid sheet over everything, instead of a see-through floating panel.
    return (
      <AnimatePresence>
        {p.chunk && (
          <Sheet key="sheet" full label={p.chunk.title ?? p.chunk.raw} onClose={p.onClose}>
            <Body key={`${p.chunk.id}:${p.chunk.title}:${p.chunk.raw}`} {...p} chunk={p.chunk} phone />
          </Sheet>
        )}
      </AnimatePresence>
    );
  }
  return (
    <AnimatePresence>
      {p.chunk && (
        <motion.aside
          key="panel"
          initial={{ opacity: 0, x: 40, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 40, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 320, damping: 32 }}
          className="glass pointer-events-auto absolute right-4 top-4 z-20 flex max-h-[calc(100%-8rem)] w-[360px] flex-col rounded-3xl"
        >
          <Body key={`${p.chunk.id}:${p.chunk.title}:${p.chunk.raw}`} {...p} chunk={p.chunk} phone={false} />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function Body({ chunk, chunks, links, onClose, onUpdate, onDelete, onConnect, onFocus, phone }: Props & { chunk: Chunk; phone: boolean }) {
  const meta = kindMeta(chunk.kind);
  const [title, setTitle] = useState(chunk.title ?? "");
  const [raw, setRaw] = useState(chunk.raw);
  const [newTag, setNewTag] = useState("");
  const [newItem, setNewItem] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkQuery, setLinkQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const related = useMemo(() => {
    const byId = new Map(chunks.map((c) => [c.id, c]));
    return links
      .filter((l) => l.a === chunk.id || l.b === chunk.id)
      .map((l) => ({ link: l, other: byId.get(l.a === chunk.id ? l.b : l.a) }))
      .filter((r): r is { link: ChunkLink; other: Chunk } => Boolean(r.other));
  }, [links, chunks, chunk.id]);

  const candidates = useMemo(() => {
    const q = linkQuery.toLowerCase();
    const taken = new Set(related.map((r) => r.other.id));
    return chunks
      .filter((c) => c.id !== chunk.id && !taken.has(c.id))
      .filter((c) => !q || (c.title ?? c.raw).toLowerCase().includes(q))
      .slice(0, 6);
  }, [chunks, chunk.id, related, linkQuery]);

  const processing = chunk.status === "processing";
  const save = (patch: Partial<Chunk> & { resort?: boolean }) => onUpdate(chunk.id, patch).catch(() => {});

  return (
    <>
      <div className={`flex items-start gap-2 p-4 pb-2 ${phone ? "pt-1" : ""}`}>
        <div className="flex-1">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wider" style={{ color: meta.color }}>
            <meta.icon className="size-3" />
            {processing ? <span className="shimmer-text normal-case tracking-normal">sorting…</span> : meta.label}
            <span className="normal-case tracking-normal text-ink-600">· {relativeTime(chunk.created_at)} via {chunk.source}</span>
          </div>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== chunk.title && save({ title: title.trim() })}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            className={`w-full bg-transparent font-semibold leading-tight tracking-tight outline-none ${phone ? "text-[22px]!" : "text-lg"}`}
            placeholder="Untitled"
          />
        </div>
        <button
          onClick={onClose}
          className={`text-ink-400 transition hover:bg-white/5 hover:text-ink-100 ${phone ? "grid size-11 place-items-center rounded-full bg-ink-800" : "rounded-lg p-1.5"}`}
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="scroll-thin flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        {(chunk.sorted_by === "rules" || chunk.status === "failed") && (
          <p className="rounded-lg bg-ink-900/70 px-3 py-2 text-xs leading-snug text-ink-400">
            Sorted by simple rules because the AI didn&apos;t answer. It&apos;s re-sorted by AI on its own once the AI endpoint works, unless you edit it first.
          </p>
        )}
        {chunk.summary && <p className="text-sm text-ink-300">{chunk.summary}</p>}

        {chunk.link_image && (
          <a href={chunk.url ?? "#"} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={chunk.link_image} alt="" className="aspect-[1.9] w-full object-cover transition duration-500 hover:scale-[1.03]" />
          </a>
        )}
        {chunk.url && (
          <a href={chunk.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl border border-k-link/20 bg-k-link/5 px-3 py-2 text-sm text-k-link transition hover:bg-k-link/10">
            <ExternalLink className="size-3.5 shrink-0" />
            <span className="truncate">{chunk.link_title ?? domainOf(chunk.url)}</span>
          </a>
        )}

        <Field label="Kind">
          <div className="flex flex-wrap gap-1.5">
            {KIND_ORDER.map((k) => {
              const m = KIND_META[k];
              const on = chunk.kind === k;
              return (
                <button
                  key={k}
                  onClick={() => !on && save({ kind: k })}
                  className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition"
                  style={on ? { color: m.color, borderColor: `${m.color}66`, background: `${m.color}1a` } : { color: "#9aa1ba", borderColor: "#222736" }}
                >
                  <m.icon className="size-3" /> {m.label}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label={chunk.kind === "event" ? "When" : "When / remind me"}>
          <WhenField chunk={chunk} save={save} />
        </Field>

        {(chunk.kind === "list" || chunk.items.length > 0) && (
          <Field label="Items">
            <ul className="space-y-1">
              <AnimatePresence initial={false}>
                {chunk.items.map((item, i) => (
                  <motion.li key={`${i}-${item.text}`} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="group flex items-center gap-2">
                    <button
                      onClick={() => save({ items: chunk.items.map((it, j) => (j === i ? { ...it, done: !it.done } : it)) })}
                      className={`grid size-4.5 shrink-0 place-items-center rounded-md border transition ${item.done ? "border-k-task bg-k-task text-ink-950" : "border-ink-600 hover:border-ink-400"}`}
                      aria-label={item.done ? "Mark not done" : "Mark done"}
                    >
                      {item.done && <Check className="size-3" strokeWidth={3} />}
                    </button>
                    <span className={`flex-1 text-sm transition ${item.done ? "text-ink-400 line-through" : "text-ink-200"}`}>{item.text}</span>
                    <button onClick={() => save({ items: chunk.items.filter((_, j) => j !== i) })} className="text-ink-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" aria-label="Remove item">
                      <X className="size-3.5" />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newItem.trim()) return;
                save({ items: [...chunk.items, { text: newItem.trim(), done: false }] });
                setNewItem("");
              }}
              className="mt-1.5 flex items-center gap-2"
            >
              <Plus className="size-4 text-ink-600" />
              <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add item" className="h-7 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-600" />
            </form>
          </Field>
        )}

        <Field label="Tags">
          <div className="flex flex-wrap items-center gap-1.5">
            {chunk.tags.map((t) => (
              <span key={t} className="group flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs" style={{ color: tagColor(t), borderColor: tagColor(t, 0.3), background: tagColor(t, 0.08) }}>
                #{t}
                <button onClick={() => save({ tags: chunk.tags.filter((x) => x !== t) })} className="opacity-50 hover:opacity-100" aria-label={`Remove ${t}`}>
                  <X className="size-3" />
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const t = newTag.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
                if (t && !chunk.tags.includes(t)) save({ tags: [...chunk.tags, t] });
                setNewTag("");
              }}
            >
              <input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="+ tag" className="h-6 w-20 bg-transparent text-xs outline-none placeholder:text-ink-600" />
            </form>
          </div>
        </Field>

        <Field label="What you sent">
          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            onBlur={() => raw.trim() && raw !== chunk.raw && save({ raw: raw.trim() })}
            rows={Math.min(8, raw.split("\n").length + 1)}
            className="w-full resize-none rounded-xl border border-ink-700 bg-ink-900/70 p-3 text-sm leading-relaxed text-ink-200 outline-none focus:border-accent/60"
          />
        </Field>

        <Field label="Connected">
          <ul className="space-y-1">
            {related.map(({ link, other }) => (
              <li key={other.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-white/[0.03]">
                {link.created_by === "ai" ? <Sparkles className="size-3.5 shrink-0 text-accent" /> : <Link2 className="size-3.5 shrink-0 text-ink-400" />}
                <button onClick={() => onFocus(other.id)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-sm text-ink-200">{other.title ?? other.raw}</div>
                  {link.reason && <div className="truncate text-xs text-ink-400">{link.reason}</div>}
                </button>
                <button onClick={() => onConnect(chunk.id, other.id, false)} className="text-ink-600 opacity-0 transition group-hover:opacity-100 hover:text-rose-300" aria-label="Disconnect">
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {linking ? (
            <div className="mt-1.5 rounded-xl border border-ink-700 bg-ink-900/70 p-1.5">
              <input autoFocus value={linkQuery} onChange={(e) => setLinkQuery(e.target.value)} placeholder="Find a chunk to connect" className="h-8 w-full bg-transparent px-1.5 text-sm outline-none placeholder:text-ink-600" />
              {candidates.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onConnect(chunk.id, c.id, true);
                    setLinking(false);
                    setLinkQuery("");
                  }}
                  className="block w-full truncate rounded-lg px-1.5 py-1 text-left text-sm text-ink-300 hover:bg-white/5"
                >
                  {c.title ?? c.raw}
                </button>
              ))}
            </div>
          ) : (
            <button onClick={() => setLinking(true)} className="mt-1 flex items-center gap-1.5 px-1 text-xs text-ink-400 hover:text-ink-100">
              <Plus className="size-3.5" /> Connect to…
            </button>
          )}
        </Field>
      </div>

      <div className={`flex items-center gap-2 border-t border-white/5 p-3 ${phone ? "bg-ink-850 px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] [&>button]:h-12 [&>button]:min-w-12 [&>button]:rounded-2xl [&>button:first-child]:text-base" : ""}`}>
        {chunk.done ? (
          <button
            onClick={() => save({ done: false })}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink-700 text-sm font-medium text-ink-200 transition active:scale-[0.98]"
          >
            <Check className="size-4" /> Not done
          </button>
        ) : (
          <HoldButton
            label="Done (press and hold)"
            onComplete={() => save({ done: true })}
            fill="rgba(52, 211, 153, 0.35)"
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-k-task/15 text-sm font-medium text-k-task transition hover:bg-k-task/25"
          >
            <Check className="size-4" /> Hold for done
          </HoldButton>
        )}
        <button onClick={() => save({ resort: true, raw })} disabled={processing} title="Sort again with AI" className="grid size-9 place-items-center rounded-xl bg-ink-800 text-ink-300 transition hover:text-ink-100 disabled:opacity-50">
          <RefreshCw className={`size-4 ${processing ? "animate-spin" : ""}`} />
        </button>
        <button
          onClick={() => (confirmDelete ? onDelete(chunk.id) : setConfirmDelete(true))}
          onMouseLeave={() => setConfirmDelete(false)}
          title="Delete"
          className={`flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm transition ${confirmDelete ? "bg-rose-500/20 text-rose-200" : "bg-ink-800 text-ink-300 hover:text-rose-300"}`}
        >
          <Trash2 className="size-4" />
          {confirmDelete && "Delete?"}
        </button>
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-400">{label}</h4>
      {children}
    </section>
  );
}
