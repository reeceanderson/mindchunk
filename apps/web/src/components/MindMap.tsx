"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import { api, type Chunk, type ChunkLink } from "./useChunks";
import { INBOX, layoutMap, primaryTagOf, type Placed } from "./mapLayout";
import { nodeTypes } from "./nodes";
import { kindMeta } from "./kinds";
import type { OpenMenu } from "./ContextMenu";
import { PHONE_QUERY } from "./useIsPhone";
import { AnimatePresence } from "motion/react";
import { CornerDownRight, Move } from "lucide-react";
import DropChoice from "./DropChoice";

type Props = {
  chunks: Chunk[];
  links: ChunkLink[];
  hubLabel: string;
  matches: (c: Chunk) => boolean;
  filtering: boolean;
  selectedId: string | null;
  freshIds: Set<string>;
  focus: { id: string; nonce: number } | null;
  onSelect: (id: string | null, focus?: boolean) => void;
  onMoveChunk: (id: string, pos: Placed) => void;
  /** Makes a card a subtask of another (dropped onto it, then picked from the menu). */
  onSubtask: (id: string, parentId: string) => void;
  onMenu: OpenMenu;
};

const TAG_KEY = "mindchunk.tagPositions";

/** Fit the map into the space the floating sidebar (or the phone's top bar) and capture bar leave free. */
function fitOptions() {
  if (typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches) {
    const bar = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 160;
    // Don't shrink past readable on a phone: pan to see the rest.
    return { padding: { top: `${bar + 8}px`, right: "16px", bottom: "120px", left: "16px" }, duration: 800, maxZoom: 1, minZoom: 0.55 } as const;
  }
  const wide = typeof window !== "undefined" && window.innerWidth >= 1024;
  return {
    padding: { top: "100px", right: "48px", bottom: "140px", left: wide ? "48px" : "32px" },
    duration: 800,
    maxZoom: 1,
  } as const;
}

function MapInner(props: Props) {
  const { chunks, links, hubLabel, matches, filtering, selectedId, freshIds, focus, onSelect, onMoveChunk } = props;
  const flow = useReactFlow();
  // Where tag bubbles were dragged. Saved on the server so every device shows the same map;
  // a browser that kept its own copy from before uploads it once.
  const [tagOverrides, setTagOverrides] = useState<Record<string, Placed>>({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const legacy = localStorage.getItem(TAG_KEY);
      if (legacy) {
        try {
          await api("/api/tags/positions", { method: "POST", body: JSON.stringify({ positions: JSON.parse(legacy) }) });
          localStorage.removeItem(TAG_KEY);
        } catch {}
      }
      try {
        const { positions } = await api<{ positions: Record<string, Placed> }>("/api/tags/positions");
        if (!cancelled) setTagOverrides(positions);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const dragging = useRef(false);
  // A topic being dragged: where it started, and where each of its cards started.
  // Cards you placed by hand (pinned) are listed too, so they come along and get saved.
  // What moves along with the node being dragged: a topic's cards, or a card's subtasks.
  const dragStart = useRef<{ tag: string | null; x: number; y: number; members: Map<string, Placed>; pinned: Set<string> } | null>(null);
  // A card dropped on another card, waiting for "make it a subtask" or "just move it here".
  const [dropped, setDropped] = useState<{ id: string; target: string; x: number; y: number; title: string; targetTitle: string; settle: () => void } | null>(null);

  const layout = useMemo(() => layoutMap(chunks, tagOverrides), [chunks, tagOverrides]);

  const computedNodes = useMemo<Node[]>(() => {
    const tagHasMatch = new Map<string, boolean>();
    for (const c of chunks) {
      if (matches(c)) for (const t of c.tags.length ? c.tags : [INBOX]) tagHasMatch.set(t, true);
    }
    const nodes: Node[] = [
      { id: "hub", type: "hub", position: { x: 0, y: 0 }, data: { label: hubLabel, count: chunks.length }, draggable: false, selectable: false },
    ];
    for (const t of layout.tags) {
      nodes.push({
        id: `tag:${t.tag}`,
        type: "tag",
        position: t.pos,
        data: { tag: t.tag, count: t.count, dim: filtering && !tagHasMatch.get(t.tag) },
        selectable: false,
      });
    }
    // A subtask takes the colour of the topic its top-level card hangs from.
    const byId = new Map(chunks.map((c) => [c.id, c]));
    const groupOf = (c: Chunk) => {
      let top = c;
      for (let i = 0; i < 20; i++) {
        const up = byId.get(layout.parentOf.get(top.id) ?? "");
        if (!up) break;
        top = up;
      }
      return primaryTagOf(top);
    };
    for (const c of chunks) {
      nodes.push({
        id: c.id,
        type: "chunk",
        position: layout.chunkPos.get(c.id) ?? { x: 0, y: 0 },
        data: { chunk: c, group: groupOf(c), dim: filtering && !matches(c), fresh: freshIds.has(c.id), selected: c.id === selectedId },
        zIndex: c.id === selectedId ? 10 : 1,
      });
    }
    return nodes;
  }, [chunks, layout, matches, filtering, freshIds, selectedId, hubLabel]);

  const edges = useMemo<Edge[]>(() => {
    const out: Edge[] = [];
    const ids = new Set(chunks.map((c) => c.id));
    for (const t of layout.tags) {
      out.push({ id: `e:hub:${t.tag}`, source: "hub", target: `tag:${t.tag}`, type: "straight", style: { stroke: "#f4f4f1", strokeOpacity: 0.28, strokeWidth: 1.5 } });
    }
    for (const c of chunks) {
      const active = c.id === selectedId;
      const dim = filtering && !matches(c);
      const color = kindMeta(c.kind).color;
      const parent = layout.parentOf.get(c.id);
      out.push({
        id: `e:tag:${c.id}`,
        // A subtask hangs from its parent card; everything else from its topic.
        source: parent ?? `tag:${primaryTagOf(c)}`,
        target: c.id,
        type: "straight",
        style: { stroke: color, strokeOpacity: dim ? 0.05 : active ? 0.8 : 0.28, strokeWidth: active ? 2 : 1.25 },
      });
      // Secondary tags: a fainter line to each other cluster the chunk belongs to.
      for (const t of c.tags.slice(1)) {
        out.push({
          id: `e:tag2:${c.id}:${t}`,
          source: `tag:${t}`,
          target: c.id,
          type: "straight",
          style: { stroke: color, strokeOpacity: dim ? 0.03 : active ? 0.5 : 0.1, strokeWidth: 1, strokeDasharray: "2 6" },
        });
      }
    }
    for (const l of links) {
      if (!ids.has(l.a) || !ids.has(l.b)) continue;
      const active = l.a === selectedId || l.b === selectedId;
      out.push({
        id: `e:link:${l.a}:${l.b}`,
        source: l.a,
        target: l.b,
        type: "straight",
        className: "related",
        label: active && l.reason ? l.reason : undefined,
        labelStyle: { fill: "#dededb", fontSize: 11 },
        labelBgStyle: { fill: "#0b0b0b" },
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 6,
        style: { stroke: "#f4f4f1", strokeOpacity: active ? 0.95 : 0.45, strokeWidth: active ? 2 : 1.25 },
      });
    }
    return out;
  }, [chunks, links, layout, selectedId, filtering, matches]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(computedNodes);
  useEffect(() => {
    if (!dragging.current) setNodes(computedNodes);
  }, [computedNodes, setNodes]);

  // Fit everything in view once the first data has been laid out and measured.
  // Until then (and on an empty map) the hub sits in the middle of the page.
  const fitted = useRef(false);
  const measured = useNodesInitialized();
  useEffect(() => {
    if (!fitted.current && chunks.length && measured) {
      fitted.current = true;
      requestAnimationFrame(() => {
        if (window.matchMedia(PHONE_QUERY).matches) {
          // A whole map fitted onto a phone is too small to read: start on the hub at a
          // readable size, between the top bar and the capture box. Pinch or Fit for the rest.
          const bar = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 160;
          flow.setViewport({ x: window.innerWidth / 2, y: bar + (window.innerHeight - bar - 110) / 2, zoom: 0.7 }, { duration: 800 });
        } else flow.fitView(fitOptions());
      });
    }
  }, [chunks.length, measured, flow]);
  const centreHub = useCallback(() => {
    if (!fitted.current) flow.setViewport({ x: window.innerWidth / 2, y: window.innerHeight / 2, zoom: 1 });
  }, [flow]);

  useEffect(() => {
    if (!focus) return;
    const pos = layout.chunkPos.get(focus.id);
    if (!pos) return;
    // Centre it in the space left of the detail panel (right), below the top bar.
    const zoom = Math.max(flow.getZoom(), 0.85);
    const wide = window.innerWidth >= 1024;
    const shift = wide ? 380 / 2 : 0;
    flow.setCenter(pos.x + shift / zoom, pos.y, { zoom, duration: 700 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  const onNodeDragStart = useCallback(
    (_: unknown, node: Node) => {
      dragging.current = true;
      if (node.type === "tag") {
        const tag = node.id.slice(4);
        const members = new Map<string, Placed>();
        const pinned = new Set<string>();
        for (const c of chunks) {
          if (layout.primaryTag.get(c.id) !== tag) continue;
          const p = layout.chunkPos.get(c.id);
          if (!p) continue;
          members.set(c.id, p);
          if (c.pos_x != null) pinned.add(c.id);
        }
        dragStart.current = { tag, x: node.position.x, y: node.position.y, members, pinned };
        // Show which cards are coming along.
        setNodes((ns) => ns.map((n) => (members.has(n.id) ? { ...n, data: { ...n.data, carried: true } } : n)));
      } else if (node.type === "chunk") {
        // A card's subtasks come along with it.
        const members = new Map<string, Placed>();
        const pinned = new Set<string>();
        for (const c of chunks) {
          if (layout.parentOf.get(c.id) !== node.id) continue;
          const p = layout.chunkPos.get(c.id);
          if (!p) continue;
          members.set(c.id, p);
          if (c.pos_x != null) pinned.add(c.id);
        }
        dragStart.current = { tag: null, x: node.position.x, y: node.position.y, members, pinned };
        if (members.size) setNodes((ns) => ns.map((n) => (members.has(n.id) ? { ...n, data: { ...n.data, carried: true } } : n)));
      }
    },
    [chunks, layout, setNodes],
  );

  // Dragging a topic carries all its cards along, each keeping its place relative to it.
  const onNodeDrag = useCallback(
    (_: unknown, node: Node) => {
      const s = dragStart.current;
      if (!s || !s.members.size) return;
      const dx = node.position.x - s.x;
      const dy = node.position.y - s.y;
      setNodes((ns) =>
        ns.map((n) => {
          const p = s.members.get(n.id);
          return p ? { ...n, position: { x: p.x + dx, y: p.y + dy } } : n;
        }),
      );
    },
    [setNodes],
  );

  const onNodeDragStop = useCallback(
    (e: MouseEvent | TouchEvent | React.MouseEvent, node: Node) => {
      dragging.current = false;
      const s = dragStart.current;
      dragStart.current = null;
      if (node.type === "tag" && s) {
        const tag = node.id.slice(4);
        // The topic and its cards land as one block: if any of them would cover another
        // card or topic, the whole group slides to the nearest spot where none do.
        const all = flow.getNodes();
        const group = all.filter((n) => n.id === node.id || s.members.has(n.id));
        const off = freeOffset(group.map(boxOf), all.filter((n) => n.id !== node.id && !s.members.has(n.id)).map(boxOf));
        const pos = { x: node.position.x + off.x, y: node.position.y + off.y };
        const dx = pos.x - s.x;
        const dy = pos.y - s.y;
        setNodes((ns) =>
          ns.map((n) => {
            if (n.id === node.id) return { ...n, position: pos };
            const p = s.members.get(n.id);
            return p ? { ...n, position: { x: p.x + dx, y: p.y + dy }, data: { ...n.data, carried: false } } : n;
          }),
        );
        // Cards laid out automatically follow the topic's new position by themselves;
        // the ones you placed by hand are saved at their moved spot.
        if (dx || dy) {
          for (const id of s.pinned) {
            const p = s.members.get(id)!;
            onMoveChunk(id, { x: p.x + dx, y: p.y + dy });
          }
        }
        setTagOverrides({ ...tagOverrides, [tag]: pos });
        api("/api/tags/positions", { method: "PUT", body: JSON.stringify({ tag, ...pos }) }).catch(() => {});
      } else if (node.type === "chunk") {
        const members = s?.members ?? new Map<string, Placed>();
        const all = flow.getNodes();
        // Never leave a card (and its subtasks) on top of or tucked under another one:
        // slide them to the nearest free spot together.
        const settle = () => {
          const nodes = flow.getNodes();
          const self = nodes.find((n) => n.id === node.id) ?? node;
          const group = nodes.filter((n) => n.id === node.id || members.has(n.id));
          const off = freeOffset(group.map(boxOf), nodes.filter((n) => n.id !== node.id && !members.has(n.id)).map(boxOf));
          const spot = { x: self.position.x + off.x, y: self.position.y + off.y };
          const dx = spot.x - (s?.x ?? spot.x);
          const dy = spot.y - (s?.y ?? spot.y);
          setNodes((ns) =>
            ns.map((n) => {
              if (n.id === node.id) return { ...n, position: spot };
              const p = members.get(n.id);
              return p ? { ...n, position: { x: p.x + dx, y: p.y + dy }, data: { ...n.data, carried: false } } : n;
            }),
          );
          onMoveChunk(node.id, spot);
          for (const id of s?.pinned ?? []) {
            const p = members.get(id)!;
            onMoveChunk(id, { x: p.x + dx, y: p.y + dy });
          }
        };
        // Let go right on top of another card: ask whether it should become its subtask.
        const target = all.find((n) => {
          if (n.type !== "chunk" || n.id === node.id || members.has(n.id) || layout.parentOf.get(n.id) === node.id) return false;
          const b = boxOf(n);
          return Math.abs(node.position.x - b.cx) < b.w / 2 && Math.abs(node.position.y - b.cy) < b.h / 2;
        });
        if (target) {
          const point = "changedTouches" in e ? e.changedTouches[0] : (e as MouseEvent);
          const title = (c: Node) => {
            const ch = (c.data as { chunk?: Chunk }).chunk;
            return (ch?.title ?? ch?.raw ?? "").slice(0, 40);
          };
          setDropped({ id: node.id, target: target.id, x: point?.clientX ?? 0, y: point?.clientY ?? 0, title: title(node), targetTitle: title(target), settle });
          return;
        }
        settle();
      }
    },
    [tagOverrides, onMoveChunk, setNodes, flow, layout],
  );

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodeOrigin={[0.5, 0.5]}
      onNodesChange={onNodesChange}
      onNodeDragStart={onNodeDragStart}
      onNodeDrag={onNodeDrag}
      onNodeDragStop={onNodeDragStop}
      // A click on a bubble opens its actions, the same card the feed shows.
      onNodeClick={(e, n) => n.type === "chunk" && props.onMenu(e, { type: "chunk", id: n.id })}
      onPaneClick={() => onSelect(null)}
      nodesConnectable={false}
      minZoom={0.15}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
      fitView={false}
      onInit={centreHub}
      fitViewOptions={fitOptions()}
      className="!bg-transparent"
    >
      <Background variant={BackgroundVariant.Dots} gap={28} size={1.2} color="#333331" />
      <Controls showInteractive={false} position="bottom-right" className="!mb-28 !mr-4 overflow-hidden rounded-xl border border-ink-700 max-md:!mb-52 max-md:!mr-3" />
      <AnimatePresence>
        {dropped && (
          <DropChoice
            key="drop"
            x={dropped.x}
            y={dropped.y}
            title={`${dropped.title} →`}
            onDismiss={() => {
              dropped.settle();
              setDropped(null);
            }}
            options={[
              {
                label: `Subtask of “${dropped.targetTitle}”`,
                icon: CornerDownRight,
                onPick: () => {
                  setDropped(null);
                  props.onSubtask(dropped.id, dropped.target);
                },
              },
              {
                label: "Just move it here",
                icon: Move,
                onPick: () => {
                  dropped.settle();
                  setDropped(null);
                },
              },
            ]}
          />
        )}
      </AnimatePresence>
    </ReactFlow>
  );
}

/** Space kept between a dropped card and its neighbours. */
const GAP = 12;

// Node positions are their centres (the map uses nodeOrigin [0.5, 0.5]).
type Box = { cx: number; cy: number; w: number; h: number };
const boxOf = (n: Node): Box => ({ cx: n.position.x, cy: n.position.y, w: n.measured?.width ?? n.width ?? 220, h: n.measured?.height ?? n.height ?? 80 });
const overlaps = (a: Box, b: Box) => Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + GAP && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + GAP;

/**
 * How far to shift a dropped card (or a topic with its cards) so none of its boxes cover
 * any other card, topic or the hub: the smallest shift, searching outward in rings and
 * trying straight up and down first. Dropped somewhere clear, it stays put.
 */
function freeOffset(moving: Box[], others: Box[]): Placed {
  const clear = (dx: number, dy: number) => !moving.some((m) => others.some((o) => overlaps({ ...m, cx: m.cx + dx, cy: m.cy + dy }, o)));
  if (clear(0, 0)) return { x: 0, y: 0 };
  const STEP = 16;
  for (let r = STEP; r <= 2000; r += STEP) {
    const count = Math.max(8, Math.ceil((2 * Math.PI * r) / STEP));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 2 * Math.PI + Math.PI / 2;
      const x = Math.round(Math.cos(a) * r);
      const y = Math.round(Math.sin(a) * r);
      if (clear(x, y)) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

export default function MindMap(props: Props) {
  return (
    <ReactFlowProvider>
      <MapInner {...props} />
    </ReactFlowProvider>
  );
}
