import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-screens/experimental";
import { scheduleOnRN } from "react-native-worklets";
import { ChunkCard } from "@/components/ChunkCard";
import { useChunks } from "@/lib/chunks";
import { C, KIND_ORDER, kindOf } from "@/lib/theme";

const EXAMPLES = ["Call the dentist tomorrow at 9am", "Groceries: oat milk, limes, coffee", "Idea: a podcast about lost inventions", "Sam's birthday is March 14", "Remind me in 20 minutes to stretch"];

export default function Capture() {
  const { chunks, loaded, create, refresh, error } = useChunks();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [example, setExample] = useState(0);
  const [comet, setComet] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setExample((e) => (e + 1) % EXAMPLES.length), 3500);
    return () => clearInterval(t);
  }, []);

  const shown = useMemo(() => (filter ? chunks.filter((c) => c.kind === filter) : chunks), [chunks, filter]);

  // The send button pops; the text flies up into the list.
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

  return (
    // Top and bottom insets, the bottom one including the tab bar, so the composer sits just above it.
    <SafeAreaView style={s.screen} edges={{ top: true, bottom: true }}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={s.header}>
          <Text style={s.h1}>Capture</Text>
          <Text style={s.count}>{chunks.length} chunks</Text>
        </View>

        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={[null, ...KIND_ORDER]}
          keyExtractor={(k) => k ?? "all"}
          contentContainerStyle={s.chips}
          style={s.chipRow}
          renderItem={({ item }) => {
            const on = filter === item;
            const k = item ? kindOf(item) : null;
            return (
              <Pressable onPress={() => setFilter(item)} style={[s.chip, on && { backgroundColor: k ? `${k.color}22` : C.surface2, borderColor: k ? `${k.color}66` : C.border }]}>
                <Text style={[s.chipText, on && { color: k?.color ?? C.text }]}>{k ? `${k.emoji} ${k.label}s` : "All"}</Text>
              </Pressable>
            );
          }}
        />

        {!loaded ? (
          <ActivityIndicator style={s.flex} color={C.accent} />
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(c) => c.id}
            renderItem={({ item, index }) => <ChunkCard chunk={item} index={index} />}
            contentContainerStyle={s.list}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            keyboardDismissMode="on-drag"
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
            ListEmptyComponent={
              <Animated.View entering={FadeIn.delay(200)} style={s.empty}>
                <Text style={s.emptyTitle}>{error ? "Can't reach your server" : "Nothing here yet"}</Text>
                <Text style={s.emptyText}>{error ?? "Type anything below. A thought, a link, a list, or “remind me…”. It sorts itself."}</Text>
              </Animated.View>
            }
          />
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

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 },
  h1: { color: C.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8 },
  count: { color: C.faint, fontSize: 13 },
  chipRow: { flexGrow: 0, marginTop: 12 },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.borderSoft, justifyContent: "center" },
  chipText: { color: C.muted, fontSize: 13 },
  list: { padding: 16, paddingBottom: 24 },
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
