"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Filter, FilterX, Hash, Trash2 } from "lucide-react";
import type { User } from "@/lib/auth";
import { useChunks, api, type Chunk } from "./useChunks";
import MindMap from "./MindMap";
import CaptureBar from "./CaptureBar";
import Sidebar from "./Sidebar";
import PhoneBar from "./PhoneBar";
import { saveView, type View } from "./views";
import DetailPanel from "./DetailPanel";
import FeedView from "./FeedView";
import CalendarView from "./CalendarView";
import PlanAgenda from "./PlanAgenda";
import MapPeek from "./MapPeek";
import { useIsPhone } from "./useIsPhone";
import SettingsDialog from "./SettingsDialog";
import ContextMenu, { copyText, type MenuItem, type MenuState, type OpenMenu } from "./ContextMenu";
import CardActions, { type ActionsTarget } from "./CardActions";

export default function Workspace({ user, initialView = "map" }: { user: User; initialView?: View }) {
  const { chunks, links, create, update, remove, connect, removeTag } = useChunks();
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
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [actions, setActions] = useState<ActionsTarget | null>(null);
  // On a phone, tapping a map bubble shows a small preview first; "Open" shows the full sheet.
  const [peek, setPeek] = useState(false);
  const phone = useIsPhone();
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
    setPeek(false);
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

  const say = useCallback((text: string) => {
    const id = Date.now();
    setToast({ text, id });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2200);
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const closeActions = useCallback(() => setActions(null), []);

  // The right-click menu: what it offers depends on whether a bubble or a tag was clicked.
  const openMenu: OpenMenu = (e, target) => {
    e.preventDefault();
    const items: MenuItem[] = [];
    const copy = (text: string, what: string) => copyText(text).then((ok) => say(ok ? `Copied ${what}` : "Couldn't copy"));
    if (target.type === "chunk") {
      // A click on a ⋯ button opens the actions under it; a right-click opens them at the pointer.
      const el = e.currentTarget as HTMLElement | null;
      const r = e.type === "click" || (!e.clientX && !e.clientY) ? el?.getBoundingClientRect() : null;
      setActions({ id: target.id, x: r ? r.right - 300 : e.clientX, y: r ? r.bottom + 6 : e.clientY, nonce: Date.now() });
      return;
    } else {
      const t = target.tag;
      const count = chunks.filter((c) => c.tags.includes(t)).length;
      items.push(
        { heading: `#${t}` },
        tag === t
          ? { label: "Show all tags", icon: FilterX, onSelect: () => setTag(null) }
          : { label: "Show only this tag", icon: Filter, onSelect: () => setTag(t) },
        { label: "Copy tag", icon: Hash, onSelect: () => copy(`#${t}`, "tag") },
      );
      if (count)
        items.push(
          { separator: true },
          {
            label: `Remove from ${count} bubble${count === 1 ? "" : "s"}`,
            icon: Trash2,
            danger: true,
            onSelect: () => {
              if (tag === t) setTag(null);
              removeTag(t)
                .then((n) => say(`Removed #${t} from ${n} bubble${n === 1 ? "" : "s"}`))
                .catch(() => say("Couldn't remove the tag"));
            },
          },
        );
    }
    setMenu({ id: Date.now(), x: e.clientX, y: e.clientY, items });
  };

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
              onSelect={(id, f) => {
                if (id && f) focusOn(id);
                else setSelectedId(id);
                // After focusOn, which closes any preview: phones preview a tapped bubble first.
                setPeek(phone && !!id);
              }}
              onMoveChunk={(id, pos) => update(id, { pos_x: pos.x, pos_y: pos.y }).catch(() => {})}
              onMenu={openMenu}
            />
          </motion.div>
        ) : view === "calendar" ? (
          <motion.div key="calendar" className="absolute inset-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.3 }}>
            {phone ? (
              <PlanAgenda chunks={feedChunks} selectedId={selectedId} onSelect={setSelectedId} onMenu={openMenu} />
            ) : (
              <CalendarView
                chunks={feedChunks}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onSchedule={(id, patch) => update(id, patch).catch(() => {})}
                onCreateAt={(text, schedule) => create(text, schedule)}
                sidebarOpen={!collapsed}
                onMenu={openMenu}
              />
            )}
          </motion.div>
        ) : (
          <motion.div key="feed" className="absolute inset-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: 0.3 }}>
            <FeedView
              chunks={feedChunks}
              selectedId={selectedId}
              onSelect={setSelectedId}
              sidebarOpen={!collapsed}
              onMenu={openMenu}
              onRetag={(id, tags) => update(id, { tags }).catch(() => say("Couldn't save that move"))}
              onItems={(id, items) => update(id, { items }).catch(() => say("Couldn't save that"))}
              onToast={say}
            />
          </motion.div>
        )}
      </AnimatePresence>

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
        onMenu={openMenu}
      />

      <PhoneBar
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
      />

      <MapPeek
        chunk={phone && view === "map" && peek ? selected : null}
        onOpen={() => setPeek(false)}
        onClose={() => setSelectedId(null)}
        onMenu={openMenu}
      />

      <DetailPanel
        chunk={phone && view === "map" && peek ? null : selected}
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

      <AnimatePresence>{menu && <ContextMenu key={menu.id} menu={menu} onClose={closeMenu} />}</AnimatePresence>
      <CardActions
        target={actions}
        chunks={chunks}
        onClose={closeActions}
        onUpdate={update}
        onDelete={(id) => {
          if (selectedId === id) setSelectedId(null);
          remove(id).catch(() => say("Couldn't delete it"));
        }}
        onOpen={(id) => (view === "map" ? focusOn(id) : setSelectedId(id))}
        onToast={say}
      />
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="glass pointer-events-none fixed bottom-28 left-1/2 z-[60] -translate-x-1/2 rounded-full px-4 py-2 text-sm text-ink-100 shadow-xl shadow-black/40"
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
