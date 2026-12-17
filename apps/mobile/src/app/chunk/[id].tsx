import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { useChunks } from "@/lib/chunks";
import { C, KINDS, KIND_ORDER, domainOf, formatWhen, kindOf, relativeTime, tagColor } from "@/lib/theme";

export default function ChunkDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { chunks, links, update, remove } = useChunks();
  const chunk = chunks.find((c) => c.id === id);
  const [title, setTitle] = useState(chunk?.title ?? "");

  if (!chunk) {
    return (
      <View style={s.sheet}>
        <Text style={s.muted}>This chunk is gone.</Text>
      </View>
    );
  }

  const k = kindOf(chunk.kind);
  const related = links
    .filter((l) => l.a === chunk.id || l.b === chunk.id)
    .map((l) => ({ l, other: chunks.find((c) => c.id === (l.a === chunk.id ? l.b : l.a)) }))
    .filter((r) => r.other);

  const save = (patch: Parameters<typeof update>[1]) => update(chunk.id, patch).catch((e) => Alert.alert("Couldn't save", (e as Error).message));

  return (
    <ScrollView style={s.sheet} contentContainerStyle={s.content}>
      <Animated.View entering={FadeIn} style={s.headRow}>
        <Text style={[s.kind, { color: k.color }]}>
          {k.emoji} {chunk.status === "processing" ? "sorting…" : k.label.toUpperCase()}
        </Text>
        <Text style={s.muted}>
          {relativeTime(chunk.created_at)} via {chunk.source}
        </Text>
      </Animated.View>

      <TextInput
        value={title}
        onChangeText={setTitle}
        onEndEditing={() => title.trim() && title !== chunk.title && save({ title: title.trim() })}
        style={s.title}
        multiline
        placeholder="Untitled"
        placeholderTextColor={C.faint}
      />
      {chunk.summary && <Text style={s.summary}>{chunk.summary}</Text>}

      {chunk.link_image && (
        <Pressable onPress={() => chunk.url && Linking.openURL(chunk.url)}>
          <Image source={{ uri: chunk.link_image }} style={s.image} contentFit="cover" transition={300} />
        </Pressable>
      )}
      {chunk.url && (
        <Pressable onPress={() => Linking.openURL(chunk.url!)} style={s.linkRow}>
          <Text style={s.linkText} numberOfLines={1}>
            🔗 {chunk.link_title ?? domainOf(chunk.url)}
          </Text>
        </Pressable>
      )}

      {chunk.due_at && (
        <View style={s.dueBox}>
          <Text style={s.dueText}>⏰ {formatWhen(chunk.due_at)}</Text>
          <Text style={s.muted}>{chunk.remind_status === "sent" ? "sent" : relativeTime(chunk.due_at)}</Text>
        </View>
      )}

      {chunk.items.length > 0 && (
        <View style={s.block}>
          {chunk.items.map((it, i) => (
            <Animated.View key={`${i}${it.text}`} layout={LinearTransition}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  save({ items: chunk.items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) });
                }}
                style={s.item}
              >
                <View style={[s.check, it.done && s.checkOn]}>{it.done && <Text style={s.checkMark}>✓</Text>}</View>
                <Text style={[s.itemText, it.done && s.itemDone]}>{it.text}</Text>
              </Pressable>
            </Animated.View>
          ))}
        </View>
      )}

      <Text style={s.label}>Kind</Text>
      <View style={s.wrap}>
        {KIND_ORDER.map((key) => {
          const m = KINDS[key];
          const on = chunk.kind === key;
          return (
            <Pressable key={key} onPress={() => !on && save({ kind: key })} style={[s.chip, on && { borderColor: `${m.color}88`, backgroundColor: `${m.color}1f` }]}>
              <Text style={[s.chipText, on && { color: m.color }]}>
                {m.emoji} {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {chunk.tags.length > 0 && (
        <>
          <Text style={s.label}>Tags</Text>
          <View style={s.wrap}>
            {chunk.tags.map((t) => (
              <View key={t} style={[s.chip, { borderColor: tagColor(t, 0.35), backgroundColor: tagColor(t, 0.1) }]}>
                <Text style={{ color: tagColor(t), fontSize: 13 }}>#{t}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      <Text style={s.label}>What you sent</Text>
      <Text style={s.raw}>{chunk.raw}</Text>

      {related.length > 0 && (
        <>
          <Text style={s.label}>Connected</Text>
          {related.map(({ l, other }) => (
            <Pressable key={other!.id} onPress={() => router.setParams({ id: other!.id })} style={s.related}>
              <Text style={s.relatedTitle} numberOfLines={1}>
                {l.created_by === "ai" ? "✨ " : "🔗 "}
                {other!.title ?? other!.raw}
              </Text>
              {l.reason && <Text style={s.muted}>{l.reason}</Text>}
            </Pressable>
          ))}
        </>
      )}

      <Animated.View entering={FadeInDown.delay(100)} style={s.actions}>
        <Pressable
          onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            save({ done: !chunk.done });
          }}
          style={[s.btn, s.btnDone]}
        >
          <Text style={[s.btnText, { color: "#34d399" }]}>{chunk.done ? "Mark not done" : "Done"}</Text>
        </Pressable>
        <Pressable onPress={() => save({ resort: true })} style={s.btn}>
          <Text style={s.btnText}>Re-sort</Text>
        </Pressable>
        <Pressable
          onPress={() =>
            Alert.alert("Delete this chunk?", undefined, [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                  router.back();
                  remove(chunk.id).catch(() => {});
                },
              },
            ])
          }
          style={s.btn}
        >
          <Text style={[s.btnText, { color: C.danger }]}>Delete</Text>
        </Pressable>
      </Animated.View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: C.surface },
  content: { padding: 22, paddingTop: 28, paddingBottom: 60, gap: 8 },
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kind: { fontSize: 12, fontWeight: "700", letterSpacing: 0.8 },
  muted: { color: C.faint, fontSize: 13 },
  title: { color: C.text, fontSize: 24, fontWeight: "700", letterSpacing: -0.4, paddingVertical: 4 },
  summary: { color: C.text2, fontSize: 15, lineHeight: 21 },
  image: { width: "100%", aspectRatio: 1.9, borderRadius: 14, marginTop: 6 },
  linkRow: { padding: 12, borderRadius: 12, backgroundColor: "rgba(244,114,182,0.08)" },
  linkText: { color: "#f472b6", fontSize: 14 },
  dueBox: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 12, borderRadius: 12, backgroundColor: "rgba(251,191,36,0.08)", marginTop: 4 },
  dueText: { color: "#fbbf24", fontSize: 15, fontWeight: "600" },
  block: { gap: 2, marginTop: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: "#34d399", borderColor: "#34d399" },
  checkMark: { color: C.bg, fontSize: 13, fontWeight: "800" },
  itemText: { color: C.text2, fontSize: 16 },
  itemDone: { color: C.faint, textDecorationLine: "line-through" },
  label: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginTop: 14 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.border, justifyContent: "center" },
  chipText: { color: C.muted, fontSize: 13 },
  raw: { color: C.text2, fontSize: 15, lineHeight: 21, backgroundColor: C.bg, padding: 12, borderRadius: 12 },
  related: { paddingVertical: 8, gap: 2 },
  relatedTitle: { color: C.text2, fontSize: 15 },
  actions: { flexDirection: "row", gap: 8, marginTop: 24 },
  btn: { flex: 1, height: 46, borderRadius: 14, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  btnDone: { backgroundColor: "rgba(52,211,153,0.12)" },
  btnText: { color: C.text, fontSize: 15, fontWeight: "600" },
});
