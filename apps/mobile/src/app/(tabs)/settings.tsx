import * as Linking from "expo-linking";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { registerForPush } from "@/lib/push";
import type { User } from "@/lib/types";
import { C } from "@/lib/theme";

type Me = { user: User; features: { ai: boolean; telegram: boolean; telegramBot: string | null } };

export default function Settings() {
  const { request, signOut, server } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [push, setPush] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => request<Me>("/api/me").then(setMe).catch(() => {}), [request]);
  useEffect(() => {
    load();
  }, [load]);

  async function enablePush() {
    setBusy(true);
    const r = await registerForPush();
    if ("token" in r) {
      try {
        await request("/api/push-tokens", { method: "POST", body: JSON.stringify({ token: r.token }) });
        setPush("On. Reminders will arrive as notifications.");
      } catch (e) {
        setPush((e as Error).message);
      }
    } else setPush(r.error);
    setBusy(false);
  }

  async function connectTelegram() {
    try {
      const { url } = await request<{ url: string }>("/api/telegram/link", { method: "POST" });
      await Linking.openURL(url);
      setTimeout(load, 4000);
    } catch (e) {
      setPush((e as Error).message);
    }
  }

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.h1}>Settings</Text>
        {!me ? (
          <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
        ) : (
          <>
            <Group title="Account">
              <Row label="Email" value={me.user.email} />
              <Row label="Server" value={server ?? ""} />
              <Row label="Time zone" value={me.user.timezone} />
            </Group>

            <Group title="Reminders">
              <Pressable onPress={enablePush} disabled={busy} style={({ pressed }) => [s.action, pressed && s.pressed]}>
                <Text style={s.actionText}>{busy ? "Asking…" : "Turn on notifications"}</Text>
              </Pressable>
              {push && <Text style={s.note}>{push}</Text>}
            </Group>

            <Group title="Telegram">
              {!me.features.telegram ? (
                <Text style={s.note}>The server has no Telegram bot set up (TELEGRAM_BOT_TOKEN).</Text>
              ) : me.user.telegram_chat_id ? (
                <Text style={[s.note, { color: "#34d399" }]}>Connected{me.features.telegramBot ? ` to @${me.features.telegramBot}` : ""}</Text>
              ) : (
                <Pressable onPress={connectTelegram} style={({ pressed }) => [s.action, pressed && s.pressed]}>
                  <Text style={s.actionText}>Connect Telegram</Text>
                </Pressable>
              )}
            </Group>

            <Group title="AI sorting">
              <Text style={s.note}>{me.features.ai ? "On: your server sorts with its AI endpoint." : "Rules only: the server has no LLM_BASE_URL set."}</Text>
            </Group>

            <Pressable onPress={signOut} style={({ pressed }) => [s.action, s.danger, pressed && s.pressed]}>
              <Text style={[s.actionText, { color: C.danger }]}>Sign out</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={s.group}>
      <Text style={s.groupTitle}>{title}</Text>
      <View style={s.groupBody}>{children}</View>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { padding: 20, paddingBottom: 60, gap: 22 },
  h1: { color: C.text, fontSize: 32, fontWeight: "700", letterSpacing: -0.8 },
  group: { gap: 8 },
  groupTitle: { color: C.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1 },
  groupBody: { backgroundColor: C.surface, borderRadius: 18, padding: 14, gap: 10, borderWidth: 1, borderColor: C.borderSoft },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  rowLabel: { color: C.muted, fontSize: 15 },
  rowValue: { color: C.text, fontSize: 15, flexShrink: 1 },
  action: { height: 44, borderRadius: 12, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  actionText: { color: C.text, fontSize: 15, fontWeight: "600" },
  danger: { backgroundColor: "rgba(253,164,175,0.08)" },
  pressed: { opacity: 0.7 },
  note: { color: C.muted, fontSize: 14, lineHeight: 20 },
});
