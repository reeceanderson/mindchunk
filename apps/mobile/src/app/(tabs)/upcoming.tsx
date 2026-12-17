import { useMemo } from "react";
import { SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChunkCard } from "@/components/ChunkCard";
import { useChunks } from "@/lib/chunks";
import type { Chunk } from "@/lib/types";
import { C } from "@/lib/theme";

/** Reminders grouped into Overdue / Today / Tomorrow / Later. */
export default function Upcoming() {
  const { chunks } = useChunks();

  const sections = useMemo(() => {
    const now = new Date();
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const today = startOfDay(now);
    const day = 86_400_000;
    const buckets: Record<string, Chunk[]> = { Overdue: [], Today: [], Tomorrow: [], "This week": [], Later: [] };
    const due = chunks.filter((c) => c.due_at && !c.done).sort((a, b) => a.due_at!.localeCompare(b.due_at!));
    for (const c of due) {
      const t = new Date(c.due_at!).getTime();
      if (t < now.getTime()) buckets.Overdue.push(c);
      else if (t < today + day) buckets.Today.push(c);
      else if (t < today + 2 * day) buckets.Tomorrow.push(c);
      else if (t < today + 7 * day) buckets["This week"].push(c);
      else buckets.Later.push(c);
    }
    return Object.entries(buckets)
      .filter(([, data]) => data.length)
      .map(([title, data]) => ({ title, data }));
  }, [chunks]);

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <Text style={s.h1}>Upcoming</Text>
      <SectionList
        sections={sections}
        keyExtractor={(c) => c.id}
        contentContainerStyle={s.list}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <Text style={[s.section, section.title === "Overdue" && { color: C.danger }]}>{section.title}</Text>}
        renderItem={({ item, index }) => <ChunkCard chunk={item} index={index} />}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={<Text style={s.empty}>No reminders. Try “call mum tomorrow at 6pm” on the Capture tab.</Text>}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  h1: { color: C.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8, paddingHorizontal: 20, paddingTop: 8 },
  list: { padding: 16, paddingBottom: 40 },
  section: { color: C.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginTop: 18, marginBottom: 8 },
  empty: { color: C.muted, textAlign: "center", marginTop: 80, paddingHorizontal: 32, lineHeight: 20 },
});
