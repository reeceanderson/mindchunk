"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2 } from "lucide-react";
import type { Chunk } from "./useChunks";
import type { OpenMenu } from "./ContextMenu";
import { domainOf, formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";

type Props = {
  chunks: Chunk[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  sidebarOpen: boolean;
  onMenu: OpenMenu;
};

/** Everything as cards, newest first, in a masonry layout that reflows smoothly. */
export default function FeedView({ chunks, selectedId, onSelect, sidebarOpen, onMenu }: Props) {
  // The sidebar floats over the page, so the empty message is centred on the whole page.
  if (chunks.length === 0) {
    return (
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <p className="text-sm text-ink-400">Nothing matches.</p>
      </div>
    );
  }
  return (
    <div className={`scroll-thin absolute inset-0 overflow-y-auto pb-40 pr-6 pt-6 transition-[padding] duration-300 ${sidebarOpen ? "pl-[300px] max-lg:pl-6 max-lg:pt-[480px]" : "pl-6 pt-24"}`}>
      <div className="columns-1 gap-4 sm:columns-2 xl:columns-3 2xl:columns-4">
        <AnimatePresence initial={false}>
          {chunks.map((c, i) => (
            <Card key={c.id} chunk={c} index={i} selected={c.id === selectedId} onClick={() => onSelect(c.id)} onMenu={(e) => onMenu(e, { type: "chunk", id: c.id })} />
          ))}
        </AnimatePresence>
      </div>
    </div>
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
    <motion.button
      layout
      initial={{ opacity: 0, y: 20, scale: 0.97 }}
      animate={{ opacity: chunk.done ? 0.6 : 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(index, 12) * 0.025 }}
      whileHover={{ y: -2 }}
      onClick={onClick}
      onContextMenu={onMenu}
      className={`group relative mb-4 block w-full break-inside-avoid overflow-hidden rounded-2xl border bg-ink-850/80 text-left shadow-lg shadow-black/20 transition-colors ${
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
    </motion.button>
  );
}
