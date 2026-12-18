import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-screens/experimental";
import { scheduleOnRN } from "react-native-worklets";
import { FeedCard } from "@/components/FeedCard";
import { useChunks } from "@/lib/chunks";
import { C, KIND_ORDER, kindOf, tagColor } from "@/lib/theme";
import type { Chunk } from "@/lib/types";
import { useNow } from "@/lib/useNow";

const EXAMPLES = ["Call the dentist tomorrow at 9am", "Groceries: oat milk, limes, coffee", "Idea: a podcast about lost inventions", "Sam's birthday is March 14", "Remind me in 20 minutes to stretch"];

/** Rough card height, to balance the masonry columns without measuring. */
function estimate(c: Chunk) {
  const title = (c.title ?? c.raw).length;
  return (
    70 +
    Math.ceil(title / 18) * 20 +
    (c.link_image ? 95 : 0) +
    (c.summary ? Math.ceil(c.summary.length / 24) * 18 : 0) +
    Math.min(c.items.length, 7) * 24 +
    (c.tags.length || c.due_at || c.url ? 26 : 0)
  );
}

/** Everything as cards, newest first, like the web feed; filters on top, capture at the bottom. */
export default function Feed() {
  const { chunks, loaded, create, refresh, error } = useChunks();
  const now = useNow();
  const { width } = useWindowDimensions();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [example, setExample] = useState(0);
  const [comet, setComet] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setExample((e) => (e + 1) % EXAMPLES.length), 3500);
    return () => clearInterval(t);
  }, []);

  // Counts for the filter chips, like the web sidebar's Kinds and Tags.
  const kindCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of chunks) m.set(c.kind, (m.get(c.kind) ?? 0) + 1);
    return m;
  }, [chunks]);
  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of chunks) for (const t of c.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [chunks]);

  const q = search.trim().toLowerCase();
  const shown = useMemo(
    () =>
      chunks.filter((c) => {
        if (kind && c.kind !== kind) return false;
        if (tag && !c.tags.includes(tag)) return false;
        if (!q) return true;
        return [c.title, c.raw, c.summary, c.link_title, ...c.tags, ...c.items.map((i) => i.text)].some((s) => s?.toLowerCase().includes(q));
      }),
    [chunks, kind, tag, q],
  );

  const columnCount = width >= 700 ? 3 : 2;
  const groups = useMemo(() => groupByTag(shown), [shown]);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const fold = (key: string) => {
    Haptics.selectionAsync();
    setFolded((f) => {
      const n = new Set(f);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  };

  // The send button pops; the text flies up into the feed.
  const pop = useSharedValue(1);
  const cometY = useSharedValue(0);
  const cometO = useSharedValue(0);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const cometStyle = useAnimatedStyle(() => ({ opacity: cometO.get(), transform: [{ translateY: cometY.get() }, { scale: 1 + cometY.get() / 900 }] }));

  async function send() {
    const value = text.trim();
    if (!value || busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    pop.set(withSequence(withTiming(0.85, { duration: 90 }), withSpring(1, { damping: 8 })));
    setComet(value);
    cometY.set(0);
    cometO.set(1);
    cometY.set(withTiming(-420, { duration: 700, easing: Easing.bezier(0.5, 0, 0.2, 1) }));
    cometO.set(
      withTiming(0, { duration: 700, easing: Easing.in(Easing.quad) }, (done) => {
        if (done) scheduleOnRN(setComet, null);
      }),
    );
    setText("");
    setBusy(true);
    setSendError(null);
    try {
      await create(value);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setText(value);
      setSendError((e as Error).message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  }

  const filtering = Boolean(q || kind || tag);

  return (
    // Top and bottom insets, the bottom one including the tab bar, so the composer sits just above it.
    <SafeAreaView style={s.screen} edges={{ top: true, bottom: true }}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={s.header}>
          <Text style={s.h1}>Feed</Text>
          <Text style={s.count}>{filtering ? `${shown.length} of ${chunks.length}` : `${chunks.length} chunks`}</Text>
        </View>

        <View style={s.searchWrap}>
          <Text style={s.searchIcon}>⌕</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={C.faint}
            style={s.search}
            returnKeyType="search"
            clearButtonMode="while-editing"
            autoCorrect={false}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipRow} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
          <Chip
            label="All"
            on={!kind && !tag}
            onPress={() => {
              setKind(null);
              setTag(null);
            }}
          />
          {KIND_ORDER.filter((k) => kindCounts.get(k)).map((key) => {
            const m = kindOf(key);
            return (
              <Chip key={key} label={`${m.emoji} ${m.label}s`} count={kindCounts.get(key)} color={m.color} on={kind === key} onPress={() => setKind(kind === key ? null : key)} />
            );
          })}
          {tagCounts.length > 0 && <View style={s.chipSep} />}
          {tagCounts.map(([t, n]) => (
            <Chip key={t} label={`#${t}`} count={n} color={tagColor(t)} on={tag === t} onPress={() => setTag(tag === t ? null : t)} />
          ))}
        </ScrollView>

        {!loaded ? (
          <ActivityIndicator style={s.flex} color={C.accent} />
        ) : (
          <ScrollView
            style={s.flex}
            contentContainerStyle={s.feed}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor={C.accent}
                onRefresh={async () => {
                  setRefreshing(true);
                  await refresh();
                  setRefreshing(false);
                }}
              />
            }
          >
            {shown.length === 0 ? (
              <Animated.View entering={FadeIn.delay(200)} style={s.empty}>
                <Text style={s.emptyTitle}>{error ? "Can't reach your server" : filtering ? "Nothing matches" : "Nothing here yet"}</Text>
                <Text style={s.emptyText}>
                  {error ?? (filtering ? "Try another search or filter." : "Type anything below. A thought, a link, a list, or “remind me…”. It sorts itself.")}
                </Text>
              </Animated.View>
            ) : (
              <View style={s.groups}>
                {groups.map((g) => {
                  const open = !folded.has(g.key);
                  const color = g.tag ? tagColor(g.tag) : C.muted;
                  return (
                    <Animated.View
                      key={g.key}
                      layout={LinearTransition.springify().damping(22)}
                      style={[s.group, g.tag ? { borderColor: tagColor(g.tag, 0.28), backgroundColor: tagColor(g.tag, 0.05) } : s.groupLoose]}
                    >
                      <Pressable onPress={() => fold(g.key)} style={s.groupHead} accessibilityRole="button" accessibilityState={{ expanded: open }}>
                        <View style={[s.groupDot, { backgroundColor: color }]} />
                        <Text style={[s.groupTitle, { color: g.tag ? color : C.text2 }]}>{g.tag ? `#${g.tag}` : "Everything else"}</Text>
                        <Text style={s.groupCount}>{g.chunks.length}</Text>
                        <Text style={[s.groupChevron, !open && s.groupChevronShut]}>⌄</Text>
                      </Pressable>
                      {open && <Masonry chunks={g.chunks} columnCount={columnCount} now={now} />}
                    </Animated.View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        )}

        {comet && (
          <Animated.View pointerEvents="none" style={[s.comet, cometStyle]}>
            <Text style={s.cometText} numberOfLines={1}>
              {comet}
            </Text>
          </Animated.View>
        )}

        {sendError && (
          <Animated.Text entering={FadeInDown} exiting={FadeOutUp} style={s.error}>
            {sendError}
          </Animated.Text>
        )}

        <View style={s.composer}>
          <View style={s.inputWrap}>
            {!text && (
              <Animated.Text key={example} entering={FadeInDown.duration(350)} exiting={FadeOutUp.duration(250)} style={s.placeholder} numberOfLines={1}>
                {EXAMPLES[example]}
              </Animated.Text>
            )}
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              style={s.input}
              textAlignVertical="center"
              accessibilityLabel="Capture a thought"
            />
          </View>
          <Animated.View style={popStyle}>
            <Pressable onPress={send} disabled={!text.trim() || busy} style={[s.send, (!text.trim() || busy) && s.sendOff]} accessibilityLabel="Save">
              {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.sendIcon}>↑</Text>}
            </Pressable>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type Group = { key: string; tag: string | null; chunks: Chunk[] };

/**
 * Captures that share their main (first) tag, the one that also places them on the
 * map, are grouped together, busiest-recent group first. Tags with a single capture
 * go into one "Everything else" group at the end.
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
  // chunks arrive newest first, so a group's first chunk is its latest.
  groups.sort((a, b) => b.chunks[0].created_at.localeCompare(a.chunks[0].created_at));
  if (loose.length) groups.push({ key: "", tag: null, chunks: loose.sort((a, b) => b.created_at.localeCompare(a.created_at)) });
  return groups;
}

/** Cards in columns; each card goes into the currently shorter column. */
function Masonry({ chunks, columnCount, now }: { chunks: Chunk[]; columnCount: number; now: number }) {
  const cols: { items: { chunk: Chunk; index: number }[]; h: number }[] = Array.from({ length: columnCount }, () => ({ items: [], h: 0 }));
  chunks.forEach((chunk, index) => {
    const col = cols.reduce((a, b) => (b.h < a.h ? b : a));
    col.items.push({ chunk, index });
    col.h += estimate(chunk) + 10;
  });
  return (
    <View style={s.columns}>
      {cols.map((col, i) => (
        <View key={i} style={s.column}>
          {col.items.map(({ chunk, index }) => (
            <FeedCard key={chunk.id} chunk={chunk} index={index} now={now} />
          ))}
        </View>
      ))}
    </View>
  );
}

function Chip({ label, count, color, on, onPress }: { label: string; count?: number; color?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={[s.chip, on && { backgroundColor: color ? `${color}22` : C.surface2, borderColor: color ? `${color}77` : C.border }]}
    >
      <Text style={[s.chipText, color && on ? { color } : null, color && !on ? { color: `${color}cc` } : null]}>
        {label}
        {count != null && <Text style={s.chipCount}> {count}</Text>}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 },
  h1: { color: C.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8 },
  count: { color: C.faint, fontSize: 13 },
  searchWrap: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 12, height: 38, borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft },
  searchIcon: { color: C.faint, fontSize: 16 },
  search: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 0 },
  chipRow: { flexGrow: 0, marginTop: 10 },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: "center" },
  chipSep: { width: 1, height: 18, backgroundColor: C.border, marginHorizontal: 2 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.borderSoft, justifyContent: "center" },
  chipText: { color: C.muted, fontSize: 13 },
  chipCount: { color: C.faint, fontSize: 12 },
  feed: { padding: 12, paddingBottom: 24 },
  groups: { gap: 14 },
  group: { borderRadius: 24, borderWidth: 1, padding: 8, paddingTop: 0 },
  groupLoose: { borderColor: "transparent", paddingHorizontal: 0 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 6 },
  groupDot: { width: 8, height: 8, borderRadius: 4 },
  groupTitle: { fontSize: 14, fontWeight: "700", letterSpacing: 0.2 },
  groupCount: { color: C.faint, fontSize: 13, flex: 1 },
  groupChevron: { color: C.muted, fontSize: 16, lineHeight: 18 },
  groupChevronShut: { transform: [{ rotate: "-90deg" }] },
  columns: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  column: { flex: 1, gap: 10 },
  empty: { alignItems: "center", paddingTop: 80, paddingHorizontal: 32, gap: 6 },
  emptyTitle: { color: C.text2, fontSize: 17, fontWeight: "600" },
  emptyText: { color: C.muted, fontSize: 14, textAlign: "center", lineHeight: 20 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginHorizontal: 12, marginTop: 4, marginBottom: 8, padding: 6, paddingLeft: 16, borderRadius: 24, backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderSoft },
  inputWrap: { flex: 1, justifyContent: "center", minHeight: 40 },
  // The input and the cycling placeholder share one box (same padding and line height), so they line up.
  input: { color: C.text, fontSize: 16, lineHeight: 22, maxHeight: 140, paddingTop: 9, paddingBottom: 9, paddingHorizontal: 0, margin: 0, includeFontPadding: false },
  placeholder: { position: "absolute", left: 0, right: 0, top: 9, color: C.faint, fontSize: 16, lineHeight: 22, includeFontPadding: false },
  send: { width: 40, height: 40, borderRadius: 14, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  sendOff: { backgroundColor: C.border },
  sendIcon: { color: "#fff", fontSize: 20, fontWeight: "700", marginTop: -2 },
  comet: { position: "absolute", bottom: 80, alignSelf: "center", maxWidth: "80%", backgroundColor: C.accent, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8, shadowColor: C.accent, shadowOpacity: 0.8, shadowRadius: 20 },
  cometText: { color: "#fff", fontSize: 14 },
  error: { color: C.danger, textAlign: "center", fontSize: 13, marginHorizontal: 16 },
});
