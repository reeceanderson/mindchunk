"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { User } from "@/lib/auth";
import { useChunks, api, type Chunk } from "./useChunks";
import MindMap from "./MindMap";
import CaptureBar from "./CaptureBar";
import Sidebar, { type View } from "./Sidebar";
import DetailPanel from "./DetailPanel";
import FeedView from "./FeedView";
import CalendarView from "./CalendarView";
import SettingsDialog from "./SettingsDialog";

export default function Workspace({ user }: { user: User }) {
  const { chunks, links, loaded, create, update, remove, connect } = useChunks();
  const [view, setView] = useState<View>("map");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const captureRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // First visit: adopt the browser's time zone so "tomorrow at 9" means the right 9.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (user.timezone === "UTC" && tz && tz !== "UTC") {
      api("/api/me", { method: "PATCH", body: JSON.stringify({ timezone: tz }) }).catch(() => {});
    }
  }, [user.timezone]);

  // Small screens start with the sidebar folded away.
  useEffect(() => {
    if (window.innerWidth < 1024) setCollapsed(true); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  // ⌘K / Ctrl+K: capture. "/": search. Esc: close the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        captureRef.current?.focus();
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape" && !typing) {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = search.trim().toLowerCase();
  const filtering = Boolean(q || kind || tag);
  const matches = useCallback(
    (c: Chunk) => {
      if (kind && c.kind !== kind) return false;
      if (tag && !c.tags.includes(tag)) return false;
      if (!q) return true;
      return [c.title, c.raw, c.summary, c.link_title, ...c.tags, ...c.items.map((i) => i.text)]
        .some((s) => s?.toLowerCase().includes(q));
    },
    [q, kind, tag],
  );

  const selected = useMemo(() => chunks.find((c) => c.id === selectedId) ?? null, [chunks, selectedId]);
  const feedChunks = useMemo(() => chunks.filter(matches), [chunks, matches]);

  const focusOn = useCallback((id: string) => {
    setSelectedId(id);
    setFocus({ id, nonce: Date.now() });
  }, []);

  const onCapture = useCallback(
    async (text: string) => {
      const chunk = await create(text);
      setFreshIds((s) => new Set(s).add(chunk.id));
      setTimeout(() => setFreshIds((s) => {
        const n = new Set(s);
        n.delete(chunk.id);
        return n;
      }), 4000);
    },
    [create],
  );

  const name = user.name ?? user.email.split("@")[0];

  return (
    <main className="app-backdrop relative h-full w-full overflow-hidden">
      <AnimatePresence mode="wait">
        {view === "map" ? (
          <motion.div key="map" className="absolute inset-0" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35 }}>
            <MindMap
              chunks={chunks}
              links={links}
              hubLabel={name}
              matches={matches}
              filtering={filtering}
              selectedId={selectedId}
              freshIds={freshIds}
              focus={focus}
              onSelect={(id, f) => (id && f ? focusOn(id) : setSelectedId(id))}
              onMoveChunk={(id, pos) => update(id, { pos_x: pos.x, pos_y: pos.y }).catch(() => {})}
            />
          </motion.div>
        ) : view === "calendar" ? (
          <motion.div key="calendar" className="absolute inset-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.3 }}>
            <CalendarView
              chunks={feedChunks}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onSchedule={(id, patch) => update(id, patch).catch(() => {})}
              onCreateAt={(text, schedule) => create(text, schedule)}
              sidebarOpen={!collapsed}
            />
          </motion.div>
        ) : (
          <motion.div key="feed" className="absolute inset-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.3 }}>
            <FeedView chunks={feedChunks} selectedId={selectedId} onSelect={setSelectedId} sidebarOpen={!collapsed} />
          </motion.div>
        )}
      </AnimatePresence>

      {loaded && chunks.length === 0 && <EmptyState />}

      <Sidebar
        chunks={chunks}
        view={view}
        onView={setView}
        search={search}
        onSearch={setSearch}
        kind={kind}
        onKind={setKind}
        tag={tag}
        onTag={setTag}
        onFocus={(id) => (view === "map" ? focusOn(id) : setSelectedId(id))}
        onSettings={() => setSettings(true)}
        searchRef={searchRef}
        collapsed={collapsed}
        onCollapsed={setCollapsed}
      />

      <DetailPanel
        chunk={selected}
        chunks={chunks}
        links={links}
        onClose={() => setSelectedId(null)}
        onUpdate={update}
        onDelete={(id) => {
          setSelectedId(null);
          remove(id).catch(() => {});
        }}
        onConnect={(a, b, c) => connect(a, b, c).catch(() => {})}
        onFocus={(id) => (view === "map" ? focusOn(id) : setSelectedId(id))}
      />

      <CaptureBar onCapture={onCapture} inputRef={captureRef} />
      <SettingsDialog open={settings} onClose={() => setSettings(false)} />
    </main>
  );
}

function EmptyState() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4, duration: 0.6 }}
      className="pointer-events-none absolute inset-x-0 top-[58%] z-10 text-center"
    >
      <p className="text-lg font-medium text-ink-200">Your mind map starts here</p>
      <p className="mt-1 text-sm text-ink-400">Type anything below: a thought, a link, a list, or “remind me…”. It sorts itself.</p>
    </motion.div>
  );
}
