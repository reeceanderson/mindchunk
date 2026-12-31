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
export type ChunkNodeT = Node<{ chunk: Chunk; /** The topic it hangs from; colours its outline. */ group: string; dim: boolean; fresh: boolean; selected: boolean; carried?: boolean }, "chunk">;

export const HubNode = memo(function HubNode({ data }: NodeProps<HubNodeT>) {
  return (
    <div className="relative">
      <Center />
      <div className="relative grid size-28 place-items-center rounded-full border-2 border-ink-100 bg-black text-ink-100">
        <div className="text-center">
          <div className="text-base font-bold leading-tight tracking-tight">{data.label}</div>
          <div className="text-[11px]">{data.count} chunks</div>
        </div>
      </div>
    </div>
  );
});

export const TagNode = memo(function TagNode({ data }: NodeProps<TagNodeT>) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: data.dim ? 0.25 : 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      className="relative"
    >
      <Center />
      <div
        className="flex items-baseline gap-1.5 whitespace-nowrap px-3 py-1.5 text-base font-semibold tracking-tight text-paper"
        style={{ background: tagColor(data.tag) }}
      >
        {data.tag}
        <span className="text-[11px] font-medium opacity-70">{data.count}</span>
      </div>
    </motion.div>
  );
});

export const ChunkNode = memo(function ChunkNode({ data }: NodeProps<ChunkNodeT>) {
  const { chunk, group, dim, fresh, selected, carried } = data;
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
        className={`relative overflow-hidden rounded-2xl border bg-ink-850/95 px-3.5 py-3 transition-[border-color,box-shadow] duration-300 ${
          selected ? "border-ink-100 ring-1 ring-ink-100" : carried ? "border-accent/50 ring-4 ring-accent/10" : ""
        }`}
        style={selected || carried ? undefined : { borderColor: tagColor(group) }}
      >
        <div className="mb-1 flex items-center gap-1.5 text-[11px]" style={{ color: meta.color }}>
          {processing ? <Loader2 className="size-3 animate-spin" /> : <Icon className="size-3" />}
          {processing ? <span className="shimmer-text">sorting…</span> : meta.label}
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
