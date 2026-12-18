import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useChunks } from "@/lib/chunks";
import { C, KINDS, KIND_ORDER, kindOf, tagColor } from "@/lib/theme";
import type { Chunk } from "@/lib/types";

/**
 * The "⋯" menu for a capture, as a bottom sheet: open, copy, done, re-sort,
 * change kind, remove a tag, delete. The phone version of the web's right-click menu.
 */
export function ChunkMenu({ chunk, onClose }: { chunk: Chunk; onClose: () => void }) {
  const { update, remove } = useChunks();
  const insets = useSafeAreaInsets();
  const [copied, setCopied] = useState<string | null>(null);
  const k = kindOf(chunk.kind);

  const save = (patch: Parameters<typeof update>[1]) => update(chunk.id, patch).catch((e) => Alert.alert("Couldn't save", (e as Error).message));
  const act = (fn: () => void) => () => {
    Haptics.selectionAsync();
    onClose();
    fn();
  };
  const copy = (what: string, text: string) => async () => {
    await Clipboard.setStringAsync(text);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(what);
    setTimeout(onClose, 550);
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View entering={SlideInDown.springify().damping(22)} style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.grabber} />
        <Text style={[s.kind, { color: k.color }]}>
          {k.emoji} {k.label.toUpperCase()}
        </Text>
        <Text style={s.title} numberOfLines={2}>
          {chunk.title ?? chunk.raw}
        </Text>

        <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingBottom: 4 }}>
          <Row icon="✏️" label="Open and edit" onPress={act(() => router.push({ pathname: "/chunk/[id]", params: { id: chunk.id } }))} />
          <Row icon="📋" label={copied === "text" ? "Copied ✓" : "Copy text"} onPress={copy("text", chunk.raw)} />
          {chunk.title && chunk.title !== chunk.raw && <Row icon="🔤" label={copied === "title" ? "Copied ✓" : "Copy title"} onPress={copy("title", chunk.title)} />}
          {chunk.url && <Row icon="🔗" label={copied === "link" ? "Copied ✓" : "Copy link"} onPress={copy("link", chunk.url)} />}
          <View style={s.sep} />
          <Row icon={chunk.done ? "↩️" : "✅"} label={chunk.done ? "Mark not done" : "Mark done"} onPress={act(() => save({ done: !chunk.done }))} />
          <Row icon="✨" label="Re-sort with AI" onPress={act(() => save({ resort: true }))} />

          <Text style={s.heading}>Kind</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {KIND_ORDER.map((key) => {
              const m = KINDS[key];
              const on = chunk.kind === key;
              return (
                <Pressable
                  key={key}
                  onPress={on ? undefined : act(() => save({ kind: key }))}
                  style={[s.chip, on && { borderColor: `${m.color}88`, backgroundColor: `${m.color}1f` }]}
                >
                  <Text style={[s.chipText, on && { color: m.color }]}>
                    {m.emoji} {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {chunk.tags.length > 0 && (
            <>
              <Text style={s.heading}>Remove tag</Text>
              <View style={s.wrap}>
                {chunk.tags.map((t) => (
                  <Pressable
                    key={t}
                    onPress={act(() => save({ tags: chunk.tags.filter((x) => x !== t) }))}
                    style={[s.chip, { borderColor: tagColor(t, 0.35), backgroundColor: tagColor(t, 0.1) }]}
                    accessibilityLabel={`Remove tag ${t}`}
                  >
                    <Text style={{ color: tagColor(t), fontSize: 13 }}>#{t}  ✕</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <View style={s.sep} />
          <Row
            icon="🗑️"
            label="Delete"
            danger
            onPress={() =>
              Alert.alert("Delete this capture?", undefined, [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: () => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    onClose();
                    remove(chunk.id).catch(() => {});
                  },
                },
              ])
            }
          />
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

function Row({ icon, label, onPress, danger }: { icon: string; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Animated.View entering={FadeIn}>
      <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && s.rowPressed]} accessibilityRole="button">
        <Text style={s.icon}>{icon}</Text>
        <Text style={[s.label, danger && { color: C.danger }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderColor: C.borderSoft,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  grabber: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: C.border, marginBottom: 12 },
  kind: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8, paddingHorizontal: 6 },
  title: { color: C.text, fontSize: 18, fontWeight: "600", paddingHorizontal: 6, marginTop: 2, marginBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, height: 48, borderRadius: 12 },
  rowPressed: { backgroundColor: C.surface2 },
  icon: { fontSize: 17, width: 24, textAlign: "center" },
  label: { color: C.text, fontSize: 16 },
  sep: { height: 1, backgroundColor: C.borderSoft, marginVertical: 6, marginHorizontal: 8 },
  heading: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginTop: 12, marginBottom: 8, paddingHorizontal: 8 },
  chips: { gap: 8, paddingHorizontal: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 8 },
  chip: { paddingHorizontal: 12, height: 34, borderRadius: 17, borderWidth: 1, borderColor: C.border, justifyContent: "center" },
  chipText: { color: C.muted, fontSize: 13 },
});
