"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";
import { domainOf, formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";

type Props = {
  chunks: Chunk[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  sidebarOpen: boolean;
  onMenu: OpenMenu;
  /** Saves a chunk's new tag list; the first tag decides its group. */
  onRetag: (id: string, tags: string[]) => void;
  onToast: (text: string) => void;
};

type Group = { key: string; tag: string | null; chunks: Chunk[] };

/**
 * Captures that share their main (first) tag, the one that also places them on the
 * map, are grouped together, most recently active group first. Tags with a single
 * capture go into one "Everything else" group at the end.
 */
function groupByTag(chunks: Chunk[]): Group[] {
  const by = new Map<string, Chunk[]>();
  for (const c of chunks) {
    const t = c.tags[0] ?? "";
    by.set(t, [...(by.get(t) ?? []), c]);
  }
  const groups: Group[] = [];
  const loose: Chunk[] = [];
  for (const [t, cs] of by) {
    if (t && cs.length >= 2) groups.push({ key: t, tag: t, chunks: cs });
    else loose.push(...cs);
  }
  // Chunks arrive newest first, so a group's first chunk is its latest.
  groups.sort((a, b) => b.chunks[0].created_at.localeCompare(a.chunks[0].created_at));
  if (loose.length) groups.push({ key: "", tag: null, chunks: loose.sort((a, b) => b.created_at.localeCompare(a.created_at)) });
  return groups;
}

/** Lowercase, dashes for spaces, letters and digits only: the same shape the server's tags have. */
function cleanTag(t: string): string {
  return t.toLowerCase().replace(/^#/, "").trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 24);
}

/** The tag list with `tag` moved (or added) to the front, which puts the chunk in that tag's group. */
function withFront(tags: string[], tag: string): string[] {
  return [tag, ...tags.filter((t) => t !== tag)].slice(0, 8);
}

/** A name to suggest when two loose cards are dropped together. */
function suggestTag(a: Chunk, b: Chunk): string {
  return a.tags.find((t) => b.tags.includes(t)) ?? b.tags[0] ?? a.tags[0] ?? "";
}

type Naming = { a: string; b: string; x: number; y: number; value: string };

/**
 * Everything as cards, newest first, grouped by tag into tinted boxes, each a masonry
 * that reflows smoothly. Cards can be dragged into a group, out of one (onto
 * "Everything else"), or onto a loose card to start a new group with it.
 */
export default function FeedView({ chunks, selectedId, onSelect, sidebarOpen, onMenu, onRetag, onToast }: Props) {
  const groups = useMemo(() => groupByTag(chunks), [chunks]);
  const groupTags = useMemo(() => new Set(groups.flatMap((g) => (g.tag ? [g.tag] : []))), [groups]);
  const byId = useMemo(() => new Map(chunks.map((c) => [c.id, c])), [chunks]);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  // What the dragged card is over: "g:<tag>", "loose", or "c:<chunk id>".
  const [over, setOver] = useState<string | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);

  const fold = (key: string) =>
    setFolded((f) => {
      const n = new Set(f);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const dragged = dragId ? byId.get(dragId) : undefined;
  /** The group a chunk currently sits in, or null when it is loose. */
  const groupOf = (c: Chunk) => (c.tags[0] && groupTags.has(c.tags[0]) ? c.tags[0] : null);

  const endDrag = () => {
    setDragId(null);
    setOver(null);
  };

  /** Marks a drop target as active while a card is held over it. */
  const target = (key: string, allowed: boolean) => (e: React.DragEvent) => {
    if (!dragged || !allowed) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (over !== key) setOver(key);
  };

  const joinGroup = (c: Chunk, tag: string) => {
    onRetag(c.id, withFront(c.tags, tag));
    onToast(`Moved to #${tag}`);
  };

  const leaveGroup = (c: Chunk) => {
    const from = groupOf(c);
    if (!from) return;
    const rest = c.tags.filter((t) => t !== from);
    // Lead with a tag that has no group of its own, so the card really lands loose.
    const lead = rest.find((t) => !groupTags.has(t));
    onRetag(c.id, lead ? withFront(rest, lead) : rest);
    onToast(`Took it out of #${from}`);
  };

  const makeGroup = (n: Naming) => {
    const tag = cleanTag(n.value);
    const a = byId.get(n.a);
    const b = byId.get(n.b);
    setNaming(null);
    if (!tag || !a || !b) return;
    onRetag(a.id, withFront(a.tags, tag));
    onRetag(b.id, withFront(b.tags, tag));
    onToast(`Grouped as #${tag}`);
  };

  const showLooseZone = !!dragged && groupOf(dragged) !== null && !groups.some((g) => g.tag === null);

  // The sidebar floats over the page, so the empty message is centred on the whole page.
  if (chunks.length === 0) {
    return (
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <p className="text-sm text-ink-400">Nothing matches.</p>
      </div>
    );
  }
  return (
    <div
      onDragOver={(e) => {
        if (dragged && over !== null) setOver(null);
        if (dragged) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        endDrag();
      }}
      className={`scroll-thin absolute inset-0 overflow-y-auto pb-40 pr-6 pt-6 transition-[padding] duration-300 ${sidebarOpen ? "pl-[300px] max-lg:pl-6 max-lg:pt-[480px]" : "pl-6 pt-24"}`}
    >
      <div className="space-y-5">
        <AnimatePresence initial={false}>
          {groups.map((g) => {
            const open = !folded.has(g.key);
            const zone = g.tag ? `g:${g.tag}` : "loose";
            // A tagged group takes cards from anywhere else; the loose group takes cards out of a group.
            const accepts = !!dragged && (g.tag ? groupOf(dragged) !== g.tag : groupOf(dragged) !== null);
            const hot = over === zone;
            return (
              <motion.section
                key={g.key || "loose"}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0, scale: hot ? 1.008 : 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ type: "spring", stiffness: 260, damping: 28 }}
                onDragOver={target(zone, accepts)}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragged && accepts) {
                    if (g.tag) joinGroup(dragged, g.tag);
                    else leaveGroup(dragged);
                  }
                  endDrag();
                }}
                className={`transition-[box-shadow,border-color] duration-200 ${g.tag ? "rounded-3xl border p-3 pt-1 shadow-lg shadow-black/10" : "rounded-3xl border border-transparent px-0"} ${
                  hot ? "ring-2 ring-white/25" : accepts ? "ring-1 ring-white/10" : ""
                }`}
                style={
                  g.tag
                    ? {
                        borderColor: tagColor(g.tag, hot ? 0.6 : 0.25),
                        background: `linear-gradient(180deg, ${tagColor(g.tag, hot ? 0.14 : 0.07)}, ${tagColor(g.tag, 0.02)})`,
                      }
                    : hot
                      ? { borderColor: "rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.03)" }
                      : undefined
                }
              >
                <button
                  onClick={() => fold(g.key)}
                  onContextMenu={(e) => g.tag && onMenu(e, { type: "tag", tag: g.tag })}
                  aria-expanded={open}
                  className={`flex w-full items-center gap-2 py-2.5 text-left ${g.tag ? "px-1.5" : "px-3"}`}
                >
                  <span className="size-2 rounded-full" style={{ background: g.tag ? tagColor(g.tag) : "#6b7390", boxShadow: g.tag ? `0 0 10px ${tagColor(g.tag, 0.7)}` : undefined }} />
                  <span className="text-sm font-semibold" style={{ color: g.tag ? tagColor(g.tag) : "#c9cde0" }}>
                    {g.tag ? `#${g.tag}` : "Everything else"}
                  </span>
                  <span className="text-xs text-ink-400">{g.chunks.length}</span>
                  {hot && dragged && (
                    <span className="text-xs text-ink-300">{g.tag ? `Drop to move into #${g.tag}` : "Drop to take it out of its group"}</span>
                  )}
                  <ChevronDown className={`ml-auto size-4 text-ink-400 transition-transform duration-300 ${open ? "" : "-rotate-90"}`} />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      key="cards"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="columns-1 gap-4 sm:columns-2 xl:columns-3 2xl:columns-4">
                        <AnimatePresence initial={false}>
                          {g.chunks.map((c, i) => {
                            // Dropping onto a loose card starts a new group with it.
                            const pairable = !g.tag && !!dragged && dragged.id !== c.id;
                            return (
                              <div
                                key={c.id}
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", c.title ?? c.raw);
                                  setDragId(c.id);
                                }}
                                onDragEnd={endDrag}
                                onDragOver={pairable ? target(`c:${c.id}`, true) : undefined}
                                onDrop={
                                  pairable
                                    ? (e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (dragged) {
                                          setNaming({ a: dragged.id, b: c.id, x: e.clientX, y: e.clientY, value: suggestTag(dragged, c) });
                                        }
                                        endDrag();
                                      }
                                    : undefined
                                }
                                className={`mb-4 break-inside-avoid rounded-2xl transition duration-200 ${dragId === c.id ? "opacity-40" : ""} ${
                                  over === `c:${c.id}` ? "scale-[1.02] ring-2 ring-white/40" : ""
                                }`}
                              >
                                <Card
                                  chunk={c}
                                  index={i}
                                  selected={c.id === selectedId}
                                  onClick={() => onSelect(c.id)}
                                  onMenu={(e) => onMenu(e, { type: "chunk", id: c.id })}
                                />
                              </div>
                            );
                          })}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.section>
            );
          })}
        </AnimatePresence>

        <AnimatePresence>
          {showLooseZone && (
            <motion.div
              key="loose-zone"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              onDragOver={target("loose", true)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragged) leaveGroup(dragged);
                endDrag();
              }}
              className={`grid h-24 place-items-center rounded-3xl border-2 border-dashed text-sm transition-colors ${
                over === "loose" ? "border-white/40 bg-white/[0.04] text-ink-200" : "border-white/15 text-ink-400"
              }`}
            >
              Drop here to take it out of its group
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>{naming && <NameGroup naming={naming} onChange={setNaming} onDone={makeGroup} />}</AnimatePresence>
    </div>
  );
}

/** A small popover at the drop point that names the new group. */
function NameGroup({ naming, onChange, onDone }: { naming: Naming; onChange: (n: Naming | null) => void; onDone: (n: Naming) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const left = Math.min(Math.max(naming.x - 140, 12), window.innerWidth - 292);
  const top = Math.min(naming.y + 12, window.innerHeight - 150);
  const tag = cleanTag(naming.value);
  return (
    <>
      <div className="fixed inset-0 z-40" onMouseDown={() => onChange(null)} />
      <motion.form
        initial={{ opacity: 0, scale: 0.95, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        onSubmit={(e) => {
          e.preventDefault();
          onDone(naming);
        }}
        className="glass fixed z-50 w-[280px] rounded-2xl border border-white/10 !bg-ink-850/[0.97] p-3 shadow-2xl shadow-black/50"
        style={{ left, top }}
      >
        <div className="mb-2 text-xs font-medium text-ink-300">Name the new group</div>
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-ink-900/70 px-2.5 focus-within:border-white/25">
          <span style={{ color: tag ? tagColor(tag) : undefined }} className="text-sm text-ink-400">
            #
          </span>
          <input
            ref={input}
            value={naming.value}
            onChange={(e) => onChange({ ...naming, value: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && onChange(null)}
            placeholder="e.g. trip-planning"
            aria-label="Group name"
            className="h-9 w-full bg-transparent text-sm text-ink-100 outline-none placeholder:text-ink-600"
          />
        </div>
        <div className="mt-2.5 flex justify-end gap-2">
          <button type="button" onClick={() => onChange(null)} className="rounded-lg px-3 py-1.5 text-xs text-ink-300 hover:bg-white/5">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!tag}
            className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-medium text-ink-950 transition hover:bg-white disabled:opacity-40"
          >
            Group
          </button>
        </div>
      </motion.form>
    </>
  );
}

function Card({
  chunk,
  index,
  selected,
  onClick,
  onMenu,
}: {
  chunk: Chunk;
  index: number;
  selected: boolean;
  onClick: () => void;
  onMenu: (e: React.MouseEvent) => void;
}) {
  const meta = kindMeta(chunk.kind);
  const processing = chunk.status === "processing";
  return (
    <motion.div
      layout
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      initial={{ opacity: 0, y: 20, scale: 0.97 }}
      animate={{ opacity: chunk.done ? 0.6 : 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(index, 12) * 0.025 }}
      whileHover={{ y: -2 }}
      onClick={onClick}
      onContextMenu={onMenu}
      className={`group relative block w-full cursor-pointer overflow-hidden rounded-2xl border bg-ink-850/80 text-left shadow-lg shadow-black/20 transition-colors ${
        selected ? "border-white/30" : "border-white/[0.06] hover:border-white/15"
      }`}
    >
      {chunk.link_image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={chunk.link_image} alt="" className="aspect-[1.9] w-full object-cover opacity-90 transition duration-500 group-hover:scale-[1.02] group-hover:opacity-100" />
      )}
      <div className="p-4">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-wider" style={{ color: meta.color }}>
          {processing ? <Loader2 className="size-3 animate-spin" /> : <meta.icon className="size-3" />}
          {processing ? <span className="shimmer-text normal-case tracking-normal">sorting…</span> : meta.label}
          <span className="ml-auto normal-case tracking-normal text-ink-600">{relativeTime(chunk.created_at)}</span>
        </div>
        <div className={`font-medium leading-snug text-ink-100 ${chunk.done ? "line-through decoration-ink-400" : ""}`}>{chunk.title ?? chunk.raw}</div>
        {chunk.summary && <p className="mt-1 text-sm text-ink-300">{chunk.summary}</p>}
        {!chunk.summary && chunk.title && chunk.raw !== chunk.title && chunk.items.length === 0 && (
          <p className="mt-1 line-clamp-3 text-sm text-ink-400">{chunk.raw}</p>
        )}
        {chunk.items.length > 0 && (
          <ul className="mt-2 space-y-1">
            {chunk.items.slice(0, 6).map((it, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className={`grid size-3.5 place-items-center rounded border ${it.done ? "border-k-task bg-k-task text-ink-950" : "border-ink-600"}`}>
                  {it.done && <Check className="size-2.5" strokeWidth={3} />}
                </span>
                <span className={it.done ? "text-ink-400 line-through" : "text-ink-200"}>{it.text}</span>
              </li>
            ))}
            {chunk.items.length > 6 && <li className="text-xs text-ink-400">+{chunk.items.length - 6} more</li>}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {chunk.due_at && (
            <span className="rounded-full bg-k-reminder/10 px-2 py-0.5 text-xs text-k-reminder" title={formatWhen(chunk.due_at)}>
              ⏰ {relativeTime(chunk.due_at)}
            </span>
          )}
          {chunk.url && <span className="rounded-full bg-k-link/10 px-2 py-0.5 text-xs text-k-link">{domainOf(chunk.url)}</span>}
          {chunk.tags.map((t) => (
            <span key={t} className="text-xs" style={{ color: tagColor(t, 0.85) }}>
              #{t}
            </span>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
