import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, SectionList, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChunkCard } from "@/components/ChunkCard";
import { useChunks } from "@/lib/chunks";
import { useNow } from "@/lib/useNow";
import type { Chunk } from "@/lib/types";
import { C, kindOf } from "@/lib/theme";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/**
 * What's coming: a two-week strip with a dot for each busy day (tap one to see
 * just that day), and below it everything scheduled, grouped Overdue / Today / … / Later.
 */
export default function Upcoming() {
  const { chunks } = useChunks();
  const [day, setDay] = useState<number | null>(null);
  const now = useNow();
  const today = startOfDay(new Date(now));

  const due = useMemo(
    () => chunks.filter((c) => c.due_at && !c.done).sort((a, b) => a.due_at!.localeCompare(b.due_at!)),
    [chunks],
  );

  const strip = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const start = new Date(today + i * DAY + 12 * 3_600_000); // midday dodges DST edges
        const t = startOfDay(start);
        const items = due.filter((c) => startOfDay(new Date(c.due_at!)) === t);
        return { t, date: start, items };
      }),
    [due, today],
  );

  const sections = useMemo(() => {
    if (day !== null) {
      const items = due.filter((c) => startOfDay(new Date(c.due_at!)) === day);
      return [{ title: new Date(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }), data: items }];
    }
    const buckets: Record<string, Chunk[]> = { Overdue: [], Today: [], Tomorrow: [], "This week": [], Later: [] };
    for (const c of due) {
      const t = new Date(c.due_at!).getTime();
      const allDayToday = c.all_day && startOfDay(new Date(t)) === today;
      if (t < now && !allDayToday) buckets.Overdue.push(c);
      else if (t < today + DAY) buckets.Today.push(c);
      else if (t < today + 2 * DAY) buckets.Tomorrow.push(c);
      else if (t < today + 7 * DAY) buckets["This week"].push(c);
      else buckets.Later.push(c);
    }
    return Object.entries(buckets)
      .filter(([, data]) => data.length)
      .map(([title, data]) => ({ title, data }));
  }, [due, day, today, now]);

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <Text style={s.h1}>Upcoming</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}>
        {strip.map(({ t, date, items }) => {
          const on = day === t;
          const isToday = t === today;
          return (
            <Pressable
              key={t}
              onPress={() => {
                Haptics.selectionAsync();
                setDay(on ? null : t);
              }}
              style={[s.day, on && s.dayOn]}
            >
              <Text style={[s.dow, isToday && { color: C.accent }]}>{date.toLocaleDateString(undefined, { weekday: "narrow" })}</Text>
              <Text style={[s.num, on && { color: C.bg }, isToday && !on && { color: C.accent }]}>{date.getDate()}</Text>
              <View style={s.dots}>
                {items.slice(0, 3).map((c) => (
                  <View key={c.id} style={[s.dot, { backgroundColor: on ? C.bg : kindOf(c.kind).color }]} />
                ))}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <SectionList
        sections={sections}
        keyExtractor={(c) => c.id}
        contentContainerStyle={s.list}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Animated.Text entering={FadeIn} style={[s.section, section.title === "Overdue" && { color: C.danger }]}>
            {section.title}
          </Animated.Text>
        )}
        renderItem={({ item, index }) => (
          <Animated.View layout={LinearTransition} style={s.row}>
            <View style={s.timeCol}>
              <Text style={s.time}>{item.all_day ? "all day" : timeOf(item.due_at!)}</Text>
              {item.ends_at && !item.all_day && <Text style={s.timeEnd}>{timeOf(item.ends_at)}</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <ChunkCard chunk={item} index={index} />
            </View>
          </Animated.View>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={
          <Text style={s.empty}>
            {day !== null ? "Nothing planned this day." : "Nothing scheduled. Try “dinner with Sam friday 7-9pm” on the Capture tab."}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  h1: { color: C.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8, paddingHorizontal: 20, paddingTop: 8 },
  strip: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, gap: 6 },
  day: { width: 46, paddingVertical: 8, borderRadius: 14, alignItems: "center", gap: 2, backgroundColor: C.surface },
  dayOn: { backgroundColor: C.text },
  dow: { color: C.faint, fontSize: 11, fontWeight: "600" },
  num: { color: C.text, fontSize: 17, fontWeight: "700" },
  dots: { flexDirection: "row", gap: 3, height: 5, marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  list: { padding: 16, paddingBottom: 40 },
  section: { color: C.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginTop: 18, marginBottom: 8 },
  row: { flexDirection: "row", gap: 10 },
  timeCol: { width: 58, paddingTop: 14, alignItems: "flex-end" },
  time: { color: C.text2, fontSize: 13, fontWeight: "600" },
  timeEnd: { color: C.faint, fontSize: 12, marginTop: 2 },
  empty: { color: C.muted, textAlign: "center", marginTop: 80, paddingHorizontal: 32, lineHeight: 20 },
});
