import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router } from "expo-router";
import { memo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { useChunks } from "@/lib/chunks";
import { C, domainOf, kindOf, relativeTime, tagColor } from "@/lib/theme";
import type { Chunk } from "@/lib/types";
import { ChunkMenu } from "./ChunkMenu";

const MAX_ITEMS = 6;

/**
 * A capture as a card, like the web feed: link preview, kind, title, summary,
 * the list's items with checkboxes you can tick right here, and its time, link and tags.
 * Tap to open; ⋯ or long-press for the menu.
 */
export const FeedCard = memo(function FeedCard({ chunk, index = 0, now }: { chunk: Chunk; index?: number; now: number }) {
  const { update } = useChunks();
  const [menu, setMenu] = useState(false);
  const k = kindOf(chunk.kind);
  const processing = chunk.status === "processing";
  const overdue = chunk.due_at && !chunk.done && new Date(chunk.due_at).getTime() < now;

  const openMenu = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMenu(true);
  };
  const toggle = (i: number) => {
    Haptics.selectionAsync();
    update(chunk.id, { items: chunk.items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) }).catch(() => {});
  };

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 10) * 30).springify().damping(18)}
      exiting={FadeOut}
      layout={LinearTransition.springify().damping(20)}
    >
      <Pressable
        onPress={() => router.push({ pathname: "/chunk/[id]", params: { id: chunk.id } })}
        onLongPress={openMenu}
        delayLongPress={350}
        style={({ pressed }) => [s.card, chunk.done && s.done, pressed && s.pressed]}
      >
        {chunk.link_image && <Image source={{ uri: chunk.link_image }} style={s.image} contentFit="cover" transition={250} />}
        <View style={s.body}>
          <View style={s.head}>
            {processing ? <ActivityIndicator size="small" color={k.color} style={s.spinner} /> : <Text style={s.emoji}>{k.emoji}</Text>}
            <Text style={[s.kind, { color: k.color }]} numberOfLines={1}>
              {processing ? "sorting…" : k.label.toUpperCase()}
            </Text>
            <Text style={s.time}>{relativeTime(chunk.created_at, now)}</Text>
            <Pressable onPress={openMenu} hitSlop={12} style={({ pressed }) => [s.more, pressed && s.morePressed]} accessibilityLabel="More actions">
              <Text style={s.moreText}>⋯</Text>
            </Pressable>
          </View>

          <Text style={[s.title, chunk.done && s.strike]}>{chunk.title ?? chunk.raw}</Text>
          {chunk.summary ? (
            <Text style={s.summary}>{chunk.summary}</Text>
          ) : chunk.title && chunk.raw !== chunk.title && chunk.items.length === 0 ? (
            <Text style={s.raw} numberOfLines={3}>
              {chunk.raw}
            </Text>
          ) : null}

          {chunk.items.length > 0 && (
            <View style={s.items}>
              {chunk.items.slice(0, MAX_ITEMS).map((it, i) => (
                <Pressable
                  key={`${i}:${it.text}`}
                  onPress={() => toggle(i)}
                  hitSlop={{ top: 4, bottom: 4 }}
                  style={s.item}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: it.done }}
                >
                  <View style={[s.check, it.done && s.checkOn]}>{it.done && <Text style={s.checkMark}>✓</Text>}</View>
                  <Text style={[s.itemText, it.done && s.itemDone]}>{it.text}</Text>
                </Pressable>
              ))}
              {chunk.items.length > MAX_ITEMS && <Text style={s.moreItems}>+{chunk.items.length - MAX_ITEMS} more</Text>}
            </View>
          )}

          {(chunk.due_at || chunk.url || chunk.tags.length > 0) && (
            <View style={s.meta}>
              {chunk.due_at && (
                <View style={[s.pill, { backgroundColor: overdue ? "rgba(253,164,175,0.12)" : "rgba(251,191,36,0.1)" }]}>
                  <Text style={[s.pillText, { color: overdue ? C.danger : "#fbbf24" }]}>⏰ {relativeTime(chunk.due_at, now)}</Text>
                </View>
              )}
              {chunk.url && (
                <View style={[s.pill, { backgroundColor: "rgba(244,114,182,0.1)" }]}>
                  <Text style={[s.pillText, { color: "#f472b6" }]} numberOfLines={1}>
                    {domainOf(chunk.url)}
                  </Text>
                </View>
              )}
              {chunk.tags.map((t) => (
                <Text key={t} style={[s.tag, { color: tagColor(t, 0.9) }]}>
                  #{t}
                </Text>
              ))}
            </View>
          )}
        </View>
      </Pressable>
      {menu && <ChunkMenu chunk={chunk} onClose={() => setMenu(false)} />}
    </Animated.View>
  );
});

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.borderSoft, overflow: "hidden" },
  done: { opacity: 0.6 },
  pressed: { transform: [{ scale: 0.985 }], borderColor: "rgba(255,255,255,0.18)" },
  image: { width: "100%", aspectRatio: 1.9 },
  body: { padding: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 5 },
  spinner: { transform: [{ scale: 0.6 }], width: 14, height: 14 },
  emoji: { fontSize: 11 },
  kind: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8, flexShrink: 1 },
  time: { marginLeft: "auto", color: C.faint, fontSize: 11 },
  more: { marginRight: -6, paddingHorizontal: 6, height: 20, borderRadius: 10, justifyContent: "center" },
  morePressed: { backgroundColor: C.surface2 },
  moreText: { color: C.muted, fontSize: 16, lineHeight: 18, fontWeight: "700" },
  title: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: "600" },
  strike: { textDecorationLine: "line-through", color: C.muted },
  summary: { color: C.text2, fontSize: 13, lineHeight: 18, marginTop: 4 },
  raw: { color: C.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
  items: { marginTop: 8, gap: 2 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 3 },
  check: { width: 16, height: 16, borderRadius: 5, borderWidth: 1.5, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: "#34d399", borderColor: "#34d399" },
  checkMark: { color: C.bg, fontSize: 10, fontWeight: "900", lineHeight: 12 },
  itemText: { color: C.text2, fontSize: 13.5, flexShrink: 1 },
  itemDone: { color: C.faint, textDecorationLine: "line-through" },
  moreItems: { color: C.faint, fontSize: 12, marginTop: 2 },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 10 },
  pill: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, maxWidth: "100%" },
  pillText: { fontSize: 11.5 },
  tag: { fontSize: 11.5 },
});
