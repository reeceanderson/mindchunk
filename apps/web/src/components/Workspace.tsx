"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue } from "motion/react";
import type { User } from "@/lib/auth";
import { useChunks, api, type Chunk } from "./useChunks";
import MindMap from "./MindMap";
import CaptureBar from "./CaptureBar";
import TopBar from "./TopBar";
import { AmbientBackground } from "./fx";
import PhoneBar from "./PhoneBar";
import { saveView, type View } from "./views";
import DetailPanel from "./DetailPanel";
import FeedView from "./FeedView";
import CalendarView from "./CalendarView";
import PlanAgenda from "./PlanAgenda";
import { useIsPhone } from "./useIsPhone";
import SettingsDialog from "./SettingsDialog";
import { useVersion } from "./useVersion";
import type { OpenMenu } from "./ContextMenu";
import CardActions, { type ActionsTarget } from "./CardActions";
import ArchivePanel, { ARCHIVE_DAYS } from "./ArchivePanel";

export default function Workspace({ user, initialView = "map" }: { user: User; initialView?: View }) {
  const { chunks, links, create, update, reorder, describe, remove, connect } = useChunks();
  // How far the feed has scrolled: the top bar shrinks with it.
  const scrollY = useMotionValue(0);
  const [view, setViewState] = useState<View>(initialView);
  const setView = useCallback((v: View) => {
    setViewState(v);
    saveView(v);
  }, []);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const [actions, setActions] = useState<ActionsTarget | null>(null);
  const [archive, setArchive] = useState(false);
  const phone = useIsPhone();
  const version = useVersion();
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const captureRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // First visit: adopt the browser's time zone so "tomorrow at 9" means the right 9.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (user.timezone === "UTC" && tz && tz !== "UTC") {
      api("/api/me", { method: "PATCH", body: JSON.stringify({ timezone: tz }) }).catch(() => {});
    }
  }, [user.timezone]);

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
  // Done captures live in the archive, out of every view, until they're deleted.
  const live = useMemo(() => chunks.filter((c) => !c.done), [chunks]);
  const archived = chunks.length - live.length;
  const feedChunks = useMemo(() => live.filter(matches), [live, matches]);

  const focusOn = useCallback((id: string) => {
    setSelectedId(id);
    setFocus({ id, nonce: Date.now() });
  }, []);

  const onCapture = useCallback(
    async (text: string, images: string[] = []) => {
      const chunk = await create(text, undefined, images);
      setFreshIds((s) => new Set(s).add(chunk.id));
      setTimeout(() => setFreshIds((s) => {
        const n = new Set(s);
        n.delete(chunk.id);
        return n;
      }), 4000);
    },
    [create],
  );

  /** Puts a card under another (or, with null, takes it out); it then lays itself out next to its parent on the map. */
  const subtask = useCallback(
    (id: string, parentId: string | null) => {
      update(id, { parent_id: parentId, pos_x: null, pos_y: null }).catch(() => setToast({ text: "Couldn't save that", id: Date.now() }));
    },
    [update],
  );
  const setDone = useCallback((id: string, done: boolean) => void update(id, { done }).catch(() => {}), [update]);
  const addSubtask = useCallback((parentId: string, text: string) => void create(text, undefined, [], parentId).catch(() => {}), [create]);

  const say = useCallback((text: string) => {
    const id = Date.now();
    setToast({ text, id });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2200);
  }, []);
  const closeActions = useCallback(() => setActions(null), []);

  // Opens a capture's actions card. A small button (⋯) or a key press anchors it under the
  // element; a click on a feed card or a map bubble opens it where you clicked.
  const openMenu: OpenMenu = (e, target) => {
    e.preventDefault();
    // A card that's still being saved has nothing to act on yet.
    if (target.type !== "chunk" || target.id.startsWith("temp-")) return;
    const el = e.currentTarget as HTMLElement | null;
    const small = e.type === "click" && !!el && el.offsetWidth < 80;
    const r = small || (!e.clientX && !e.clientY) ? el?.getBoundingClientRect() : null;
    setActions({ id: target.id, x: r ? r.right - 340 : e.clientX, y: r ? r.bottom + 6 : e.clientY, nonce: Date.now() });
  };

  const openCard = (id: string, e: React.MouseEvent) => openMenu(e, { type: "chunk", id });

  const name = user.name ?? user.email.split("@")[0];

  return (
    <main className="app-backdrop relative h-full w-full overflow-hidden">
      <AmbientBackground />
      <AnimatePresence mode="wait">
        {view === "map" ? (
          <motion.div key="map" className="absolute inset-0" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35 }}>
            <MindMap
              chunks={live}
              links={links}
              hubLabel={name}
              matches={matches}
              filtering={filtering}
              selectedId={selectedId}
              freshIds={freshIds}
              focus={focus}
              onSelect={(id, f) => (id && f ? focusOn(id) : setSelectedId(id))}
              onMoveChunk={(id, pos) => update(id, { pos_x: pos.x, pos_y: pos.y }).catch(() => {})}
              onSubtask={(id, parentId) => {
                subtask(id, parentId);
                say("Made it a subtask");
              }}
              onMenu={openMenu}
            />
          </motion.div>
        ) : view === "calendar" ? (
          <motion.div key="calendar" className="absolute inset-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.3 }}>
            {phone ? (
              <PlanAgenda chunks={feedChunks} selectedId={selectedId} onSelect={openCard} onMenu={openMenu} />
            ) : (
              <CalendarView
                chunks={feedChunks}
                selectedId={selectedId}
                onSelect={openCard}
                onSchedule={(id, patch) => update(id, patch).catch(() => {})}
                onCreateAt={(text, schedule) => create(text, schedule)}
              />
            )}
          </motion.div>
        ) : (
          <motion.div key="feed" className="absolute inset-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.3 }}>
            <FeedView
              chunks={feedChunks}
              all={chunks}
              onSubtask={subtask}
              onDone={setDone}
              selectedId={selectedId}
              menuId={actions?.id ?? null}
              scrollY={scrollY}
              onReorder={(ids) => reorder(ids).catch(() => say("Couldn't save that order"))}
              onMenu={openMenu}
              onRetag={(id, tags) => update(id, { tags }).catch(() => say("Couldn't save that move"))}
              onItems={(id, items) => update(id, { items }).catch(() => say("Couldn't save that"))}
              onToast={say}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <TopBar
        chunks={live}
        archived={archived}
        onArchive={() => setArchive(true)}
        view={view}
        onView={(v) => {
          scrollY.set(0);
          setView(v);
        }}
        search={search}
        onSearch={setSearch}
        kind={kind}
        onKind={setKind}
        onFocus={openCard}
        onSettings={() => setSettings(true)}
        updateAvailable={version.updateAvailable}
        searchRef={searchRef}
        scrollY={scrollY}
      />

      <PhoneBar
        scrollY={scrollY}
        chunks={live}
        archived={archived}
        onArchive={() => setArchive(true)}
        view={view}
        onView={setView}
        search={search}
        onSearch={setSearch}
        kind={kind}
        onKind={setKind}
        tag={tag}
        onTag={setTag}
        onFocus={openCard}
        onSettings={() => setSettings(true)}
        updateAvailable={version.updateAvailable}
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
        onSubtask={subtask}
        onDone={setDone}
        onAddSubtask={addSubtask}
      />

      <CaptureBar onCapture={onCapture} inputRef={captureRef} />
      <SettingsDialog open={settings} onClose={() => setSettings(false)} version={version} />
      <ArchivePanel
        open={archive}
        chunks={chunks}
        onClose={() => setArchive(false)}
        onRestore={(id) => {
          update(id, { done: false }).catch(() => say("Couldn't restore it"));
          say("Restored");
        }}
        onDelete={(id) => remove(id).catch(() => say("Couldn't delete it"))}
        onOpen={openCard}
      />

      <CardActions
        target={actions}
        chunks={chunks}
        links={links}
        onClose={closeActions}
        onUpdate={update}
        onDescribe={describe}
        onDelete={(id) => {
          if (selectedId === id) setSelectedId(null);
          remove(id).catch(() => say("Couldn't delete it"));
        }}
        onOpen={(id) => (view === "map" ? focusOn(id) : setSelectedId(id))}
        onShow={(id) => setActions((a) => a && { ...a, id })}
        onDone={setDone}
        onToast={say}
        archiveDays={ARCHIVE_DAYS}
      />
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            // Glass toast (after UI Lora's): frosted, with a light sweep across it.
            initial={{ opacity: 0, y: 14, scale: 0.9, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 8, scale: 0.95, filter: "blur(4px)" }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="glass-strong pointer-events-none fixed bottom-28 left-1/2 z-[60] -translate-x-1/2 overflow-hidden rounded-full px-5 py-2.5 text-sm font-medium text-ink-100"
          >
            <span aria-hidden className="toast-sweep absolute inset-0" />
            <span className="relative">{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
