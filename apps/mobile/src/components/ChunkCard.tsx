import { router } from "expo-router";
import { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import type { Chunk } from "@/lib/types";
import { C, domainOf, kindOf, relativeTime, tagColor } from "@/lib/theme";

export const ChunkCard = memo(function ChunkCard({ chunk, index = 0 }: { chunk: Chunk; index?: number }) {
  const k = kindOf(chunk.kind);
  const processing = chunk.status === "processing";
  const overdue = chunk.due_at && !chunk.done && new Date(chunk.due_at).getTime() < Date.now();
  const doneItems = chunk.items.filter((i) => i.done).length;

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).springify().damping(18)} exiting={FadeOut} layout={LinearTransition.springify().damping(20)}>
      <Pressable onPress={() => router.push({ pathname: "/chunk/[id]", params: { id: chunk.id } })} style={({ pressed }) => [s.card, chunk.done && s.done, pressed && s.pressed]}>
        <View style={[s.accent, { backgroundColor: k.color, opacity: processing ? 0.3 : 0.9 }]} />
        <View style={s.head}>
          {processing ? <ActivityIndicator size="small" color={k.color} style={s.spinner} /> : <Text style={s.emoji}>{k.emoji}</Text>}
          <Text style={[s.kind, { color: k.color }]}>{processing ? "sorting…" : k.label.toUpperCase()}</Text>
          <Text style={s.time}>{relativeTime(chunk.created_at)}</Text>
        </View>
        <Text style={[s.title, chunk.done && s.strike]} numberOfLines={2}>
          {chunk.title ?? chunk.raw}
        </Text>
        {!processing && (chunk.due_at || chunk.items.length > 0 || chunk.url || chunk.tags.length > 0) && (
          <Animated.View entering={FadeIn} style={s.meta}>
            {chunk.due_at && <Text style={[s.pill, { color: overdue ? C.danger : "#fbbf24" }]}>⏰ {relativeTime(chunk.due_at)}</Text>}
            {chunk.items.length > 0 && (
              <Text style={s.metaText}>
                {doneItems}/{chunk.items.length} done
              </Text>
            )}
            {chunk.url && <Text style={[s.metaText, { color: "#f472b6" }]}>{domainOf(chunk.url)}</Text>}
            {chunk.tags.map((t) => (
              <Text key={t} style={[s.metaText, { color: tagColor(t, 0.9) }]}>
                #{t}
              </Text>
            ))}
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
});

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 18, padding: 14, paddingLeft: 17, borderWidth: 1, borderColor: C.borderSoft, overflow: "hidden" },
  done: { opacity: 0.55 },
  pressed: { transform: [{ scale: 0.985 }], borderColor: "rgba(255,255,255,0.18)" },
  accent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  spinner: { transform: [{ scale: 0.7 }] },
  emoji: { fontSize: 12 },
  kind: { fontSize: 11, fontWeight: "600", letterSpacing: 0.8 },
  time: { marginLeft: "auto", color: C.faint, fontSize: 12 },
  title: { color: C.text, fontSize: 16, lineHeight: 22, fontWeight: "500" },
  strike: { textDecorationLine: "line-through", color: C.muted },
  meta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8, alignItems: "center" },
  pill: { fontSize: 12 },
  metaText: { fontSize: 12, color: C.muted },
});
