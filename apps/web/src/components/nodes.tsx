"use client";

import { memo } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { motion } from "motion/react";
import { Check, Loader2 } from "lucide-react";
import type { Chunk } from "./useChunks";
import { CHUNK_W } from "./mapLayout";
import { domainOf, formatWhen, kindMeta, relativeTime, tagColor } from "./kinds";
import { useNow } from "./useNow";

/** Every node gets one invisible handle in its middle, so edges run centre to centre. */
function Center() {
  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <Handle type="source" position={Position.Top} isConnectable={false} />
    </>
  );
}

export type HubNodeT = Node<{ label: string; count: number }, "hub">;
export type TagNodeT = Node<{ tag: string; count: number; dim: boolean }, "tag">;
export type ChunkNodeT = Node<{ chunk: Chunk; dim: boolean; fresh: boolean; selected: boolean; carried?: boolean }, "chunk">;

export const HubNode = memo(function HubNode({ data }: NodeProps<HubNodeT>) {
  return (
    <div className="relative">
      <Center />
      <span className="absolute inset-[-40px] animate-breathe rounded-full bg-accent/30 blur-2xl" />
      <div className="relative grid size-28 place-items-center rounded-full border border-white/10 bg-gradient-to-br from-[#2a2560] to-ink-900 shadow-[0_0_60px_-10px] shadow-accent">
        <div className="text-center">
          <div className="text-sm font-semibold tracking-tight">{data.label}</div>
          <div className="text-[11px] text-ink-300">{data.count} chunks</div>
        </div>
      </div>
    </div>
  );
});

export const TagNode = memo(function TagNode({ data }: NodeProps<TagNodeT>) {
  const color = tagColor(data.tag);
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: data.dim ? 0.25 : 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      className="relative"
    >
      <Center />
      <div
        className="flex items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium backdrop-blur"
        style={{ borderColor: tagColor(data.tag, 0.35), background: tagColor(data.tag, 0.1), color }}
      >
        <span className="size-2 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />#{data.tag}
        <span className="rounded-full bg-black/30 px-1.5 text-[11px] text-ink-300">{data.count}</span>
      </div>
    </motion.div>
  );
});

export const ChunkNode = memo(function ChunkNode({ data }: NodeProps<ChunkNodeT>) {
  const { chunk, dim, fresh, selected, carried } = data;
  const meta = kindMeta(chunk.kind);
  const Icon = meta.icon;
  const now = useNow();
  const processing = chunk.status === "processing";
  const overdue = chunk.due_at && !chunk.done && new Date(chunk.due_at).getTime() < now;
  const doneItems = chunk.items.filter((i) => i.done).length;

  return (
    <motion.div
      initial={fresh ? { opacity: 0, scale: 0.3, filter: "blur(12px)" } : { opacity: 0, scale: 0.9 }}
      animate={{ opacity: dim ? 0.18 : chunk.done ? 0.55 : 1, scale: 1, filter: "blur(0px)" }}
      transition={{ type: "spring", stiffness: 220, damping: 20 }}
      style={{ width: CHUNK_W }}
      className="relative"
    >
      <Center />
      {processing && (
        <motion.span
          className="absolute -inset-[1.5px] rounded-2xl"
          style={{ background: `conic-gradient(from 0deg, transparent, ${meta.color}, transparent 40%)` }}
          animate={{ rotate: 360 }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
        />
      )}
      <div
        className={`relative overflow-hidden rounded-2xl border bg-ink-850/95 px-3.5 py-3 shadow-xl shadow-black/30 transition-[border-color,box-shadow] duration-300 ${
          selected ? "border-white/30 ring-4 ring-white/5" : carried ? "border-accent/50 ring-4 ring-accent/10" : "border-white/[0.07] hover:border-white/15"
        }`}
      >
        <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: meta.color, opacity: processing ? 0.3 : 0.9 }} />
        <div className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wider" style={{ color: meta.color }}>
          {processing ? <Loader2 className="size-3 animate-spin" /> : <Icon className="size-3" />}
          {processing ? <span className="shimmer-text normal-case tracking-normal">sorting…</span> : meta.label}
          {chunk.done && <Check className="ml-auto size-3.5 text-k-task" />}
        </div>
        <div className={`line-clamp-2 text-[13.5px] leading-snug text-ink-100 ${chunk.done ? "line-through decoration-ink-400" : ""}`}>
          {chunk.title ?? chunk.raw}
        </div>
        {!processing && (chunk.due_at || chunk.items.length > 0 || chunk.url) && (
          <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-ink-400">
            {chunk.due_at && (
              <span className={overdue ? "text-rose-300" : ""} title={formatWhen(chunk.due_at)}>
                {relativeTime(chunk.due_at, now)}
                {chunk.repeat && " ↻"}
              </span>
            )}
            {chunk.items.length > 0 && (
              <span>
                {doneItems}/{chunk.items.length} done
              </span>
            )}
            {chunk.url && <span className="truncate">{domainOf(chunk.url)}</span>}
          </div>
        )}
      </div>
    </motion.div>
  );
});

export const nodeTypes = { hub: HubNode, tag: TagNode, chunk: ChunkNode };
