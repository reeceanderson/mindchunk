import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapCanvas from "@/components/MapCanvas";
import { useAuth } from "@/lib/auth";
import { useChunks } from "@/lib/chunks";
import { C } from "@/lib/theme";

export default function MapScreen() {
  const { chunks, links } = useChunks();
  const { user } = useAuth();
  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.header}>
        <Text style={s.h1}>Map</Text>
        <Text style={s.hint}>Pinch to zoom · double-tap to fit</Text>
      </View>
      {chunks.length ? (
        <MapCanvas chunks={chunks} links={links} hubLabel={user?.name ?? user?.email.split("@")[0] ?? "You"} />
      ) : (
        <Text style={s.empty}>Your map grows as you capture things.</Text>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 },
  h1: { color: C.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8 },
  hint: { color: C.faint, fontSize: 12 },
  empty: { color: C.muted, textAlign: "center", marginTop: 120 },
});
