import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, FadeInRight, FadeOutLeft, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { normalizeServer, publicRequest, useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";
import { C } from "@/lib/theme";

export default function Login() {
  const { signIn, server: savedServer } = useAuth();
  const [step, setStep] = useState<"server" | "code">("server");
  const [server, setServer] = useState(savedServer ?? "");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const codeRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const glow = useSharedValue(0.5);
  useEffect(() => {
    glow.set(withRepeat(withSequence(withTiming(1, { duration: 2400 }), withTiming(0.5, { duration: 2400 })), -1));
  }, [glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ scale: 0.8 + glow.value * 0.4 }] }));

  async function requestCode() {
    setBusy(true);
    setError(null);
    try {
      const s = normalizeServer(server);
      const d = await publicRequest<{ emailed: boolean }>(s, "/api/auth/request", { email });
      setServer(s);
      setNote(d.emailed ? `Code sent to ${email}` : "No email service on the server: the code is in its log.");
      setStep("code");
      setTimeout(() => codeRef.current?.focus(), 300);
    } catch (e) {
      setError(`${(e as Error).message}. Check the server address and that your phone can reach it.`);
    } finally {
      setBusy(false);
    }
  }

  async function verify(value: string) {
    setBusy(true);
    setError(null);
    try {
      const d = await publicRequest<{ token: string; user: User }>(server, "/api/auth/verify", { email, code: value });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await signIn(server, d.token, d.user);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError((e as Error).message);
      setCode("");
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.center}>
        <Animated.View entering={FadeInDown.duration(600)} style={s.brand}>
          <View style={s.logo}>
            <Animated.View style={[s.logoGlow, glowStyle]} />
            <View style={s.logoDot} />
          </View>
          <Text style={s.title}>Mindchunk</Text>
          <Text style={s.subtitle}>Text it. Forget it. Find it.</Text>
        </Animated.View>

        {step === "server" ? (
          <Animated.View key="server" entering={FadeInRight} exiting={FadeOutLeft} style={s.card}>
            <Text style={s.label}>Your server</Text>
            <TextInput
              value={server}
              onChangeText={setServer}
              placeholder="https://mind.example.com or 192.168.1.10:3000"
              placeholderTextColor={C.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={s.input}
            />
            <Text style={s.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={C.faint}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              style={s.input}
              onSubmitEditing={requestCode}
            />
            <Pressable onPress={requestCode} disabled={busy || !server || !email} style={({ pressed }) => [s.button, (busy || !server || !email) && s.buttonOff, pressed && s.pressed]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Send me a code</Text>}
            </Pressable>
          </Animated.View>
        ) : (
          <Animated.View key="code" entering={FadeInRight} exiting={FadeOutLeft} style={s.card}>
            <Text style={s.note}>{note}</Text>
            <TextInput
              ref={codeRef}
              value={code}
              onChangeText={(t) => {
                const v = t.replace(/\D/g, "").slice(0, 6);
                setCode(v);
                if (v.length === 6) verify(v);
              }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={6}
              style={[s.input, s.codeInput]}
              placeholder="••••••"
              placeholderTextColor={C.border}
              editable={!busy}
            />
            <View style={s.row}>
              <Pressable onPress={() => setStep("server")}>
                <Text style={s.link}>Back</Text>
              </Pressable>
              <Pressable onPress={requestCode} disabled={busy}>
                <Text style={s.link}>{busy ? "…" : "Resend"}</Text>
              </Pressable>
            </View>
          </Animated.View>
        )}
        {error && (
          <Animated.Text entering={FadeInDown} style={s.error}>
            {error}
          </Animated.Text>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, justifyContent: "center", padding: 24, gap: 20 },
  brand: { alignItems: "center", gap: 4, marginBottom: 8 },
  logo: { width: 64, height: 64, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  logoGlow: { position: "absolute", width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(139,123,255,0.45)" },
  logoDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#d9d3ff" },
  title: { color: C.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.5 },
  subtitle: { color: C.muted, fontSize: 15 },
  card: { backgroundColor: C.surface, borderRadius: 24, padding: 20, gap: 10, borderWidth: 1, borderColor: C.borderSoft },
  label: { color: C.muted, fontSize: 13, marginTop: 4 },
  input: { backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.border, color: C.text, paddingHorizontal: 14, height: 48, fontSize: 16 },
  codeInput: { textAlign: "center", fontSize: 28, letterSpacing: 12, height: 64, fontVariant: ["tabular-nums"] },
  button: { marginTop: 8, height: 50, borderRadius: 14, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  buttonOff: { opacity: 0.5 },
  pressed: { transform: [{ scale: 0.98 }] },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  note: { color: C.text2, fontSize: 14 },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  link: { color: C.muted, fontSize: 14 },
  error: { color: C.danger, fontSize: 14, textAlign: "center" },
});
