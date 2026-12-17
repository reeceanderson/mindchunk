import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Line } from "react-native-svg";
import { CHUNK_W, layoutMap, primaryTagOf } from "@/lib/layout";
import type { Chunk, ChunkLink } from "@/lib/types";
import { C, kindOf, relativeTime, tagColor } from "@/lib/theme";

const CHUNK_H = 62;

type Props = { chunks: Chunk[]; links: ChunkLink[]; hubLabel: string };

/**
 * The mind map, phone edition: same radial layout as the web app,
 * drawn with plain views + an SVG layer for lines, moved with pinch and pan.
 */
export default function MapCanvas({ chunks, links, hubLabel }: Props) {
  const win = useWindowDimensions();
  const [size, setSize] = useState({ w: win.width, h: win.height - 160 });
  const layout = useMemo(() => layoutMap(chunks, {}), [chunks]);

  const bounds = useMemo(() => {
    let minX = -80, maxX = 80, minY = -80, maxY = 80;
    for (const t of layout.tags) {
      minX = Math.min(minX, t.pos.x - 80); maxX = Math.max(maxX, t.pos.x + 80);
      minY = Math.min(minY, t.pos.y - 30); maxY = Math.max(maxY, t.pos.y + 30);
    }
    for (const p of layout.chunkPos.values()) {
      minX = Math.min(minX, p.x - CHUNK_W / 2); maxX = Math.max(maxX, p.x + CHUNK_W / 2);
      minY = Math.min(minY, p.y - CHUNK_H / 2); maxY = Math.max(maxY, p.y + CHUNK_H / 2);
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  }, [layout]);

  const fitScale = Math.min(1, size.w / (bounds.w + 40), size.h / (bounds.h + 40));
  const fitX = -((bounds.minX + bounds.maxX) / 2) * fitScale;
  const fitY = -((bounds.minY + bounds.maxY) / 2) * fitScale;

  const scale = useSharedValue(fitScale);
  const tx = useSharedValue(fitX);
  const ty = useSharedValue(fitY);
  const start = useSharedValue({ s: 1, x: 0, y: 0 });

  // Re-fit when the map's shape changes (new tags, first load).
  useEffect(() => {
    scale.set(withTiming(fitScale, { duration: 600 }));
    tx.set(withTiming(fitX, { duration: 600 }));
    ty.set(withTiming(fitY, { duration: 600 }));
  }, [fitScale, fitX, fitY, scale, tx, ty]);

  const pan = usePanGesture({
    minDistance: 4,
    onBegin: () => {
      "worklet";
      start.set({ s: scale.value, x: tx.value, y: ty.value });
    },
    onUpdate: (e) => {
      "worklet";
      tx.set(start.get().x + e.translationX);
      ty.set(start.get().y + e.translationY);
    },
  });

  const pinch = usePinchGesture({
    onBegin: () => {
      "worklet";
      start.set({ s: scale.value, x: tx.value, y: ty.value });
    },
    onUpdate: (e) => {
      "worklet";
      const next = Math.min(2.5, Math.max(0.15, start.get().s * e.scale));
      // Zoom around the point between the fingers.
      const fx = e.focalX - size.w / 2;
      const fy = e.focalY - size.h / 2;
      const k = next / start.get().s;
      tx.set(fx - (fx - start.get().x) * k);
      ty.set(fy - (fy - start.get().y) * k);
      scale.set(next);
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: () => {
      "worklet";
      scale.set(withSpring(fitScale, { damping: 18 }));
      tx.set(withSpring(fitX, { damping: 18 }));
      ty.set(withSpring(fitY, { damping: 18 }));
    },
  });

  const gesture = useSimultaneousGestures(pan, pinch, doubleTap);

  const world = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const breathe = useSharedValue(0);
  useEffect(() => {
    breathe.set(withRepeat(withSequence(withTiming(1, { duration: 2500 }), withTiming(0, { duration: 2500 })), -1));
  }, [breathe]);
  const glow = useAnimatedStyle(() => ({ opacity: 0.35 + breathe.value * 0.4, transform: [{ scale: 1 + breathe.value * 0.2 }] }));

  const ids = new Set(chunks.map((c) => c.id));
  const tagPos = new Map(layout.tags.map((t) => [t.tag, t.pos]));
  const sx = (x: number) => x - bounds.minX;
  const sy = (y: number) => y - bounds.minY;

  return (
    <GestureDetector gesture={gesture}>
      <View style={s.fill} onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        <Animated.View style={[s.origin, { left: size.w / 2, top: size.h / 2 }, world]}>
          <Svg width={bounds.w} height={bounds.h} style={{ position: "absolute", left: bounds.minX, top: bounds.minY }}>
            {layout.tags.map((t) => (
              <Line key={`h${t.tag}`} x1={sx(0)} y1={sy(0)} x2={sx(t.pos.x)} y2={sy(t.pos.y)} stroke={C.accent} strokeOpacity={0.3} strokeWidth={1.5} />
            ))}
            {chunks.map((c) => {
              const p = layout.chunkPos.get(c.id)!;
              const t = tagPos.get(primaryTagOf(c))!;
              return <Line key={`c${c.id}`} x1={sx(t.x)} y1={sy(t.y)} x2={sx(p.x)} y2={sy(p.y)} stroke={kindOf(c.kind).color} strokeOpacity={0.3} strokeWidth={1.2} />;
            })}
            {links.filter((l) => ids.has(l.a) && ids.has(l.b)).map((l) => {
              const a = layout.chunkPos.get(l.a)!;
              const b = layout.chunkPos.get(l.b)!;
              return <Line key={`l${l.a}${l.b}`} x1={sx(a.x)} y1={sy(a.y)} x2={sx(b.x)} y2={sy(b.y)} stroke={C.accent} strokeOpacity={0.55} strokeWidth={1.2} strokeDasharray="5 6" />;
            })}
          </Svg>

          <View style={[s.hub, { left: -48, top: -48 }]}>
            <Animated.View style={[s.hubGlow, glow]} />
            <View style={s.hubCore}>
              <Text style={s.hubLabel} numberOfLines={1}>{hubLabel}</Text>
              <Text style={s.hubCount}>{chunks.length} chunks</Text>
            </View>
          </View>

          {layout.tags.map((t, i) => (
            <Animated.View key={t.tag} entering={ZoomIn.delay(i * 40).springify()} style={[s.tag, { left: t.pos.x - 70, top: t.pos.y - 15, borderColor: tagColor(t.tag, 0.35), backgroundColor: tagColor(t.tag, 0.12) }]}>
              <Text style={[s.tagText, { color: tagColor(t.tag) }]} numberOfLines={1}>
                #{t.tag} <Text style={s.tagCount}>{t.count}</Text>
              </Text>
            </Animated.View>
          ))}

          {chunks.map((c, i) => {
            const p = layout.chunkPos.get(c.id)!;
            const k = kindOf(c.kind);
            return (
              <Animated.View key={c.id} entering={FadeIn.delay(150 + Math.min(i, 30) * 20)} style={{ position: "absolute", left: p.x - CHUNK_W / 2, top: p.y - CHUNK_H / 2 }}>
                <Pressable onPress={() => router.push({ pathname: "/chunk/[id]", params: { id: c.id } })} style={({ pressed }) => [s.chunk, c.done && { opacity: 0.5 }, pressed && { borderColor: "rgba(255,255,255,0.3)" }]}>
                  <View style={[s.accent, { backgroundColor: k.color }]} />
                  <Text style={[s.kind, { color: k.color }]}>{c.status === "processing" ? "sorting…" : k.label.toUpperCase()}</Text>
                  <Text style={s.title} numberOfLines={2}>{c.title ?? c.raw}</Text>
                  {c.due_at && <Text style={s.due}>{relativeTime(c.due_at)}</Text>}
                </Pressable>
              </Animated.View>
            );
          })}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, overflow: "hidden" },
  origin: { position: "absolute", width: 0, height: 0 },
  hub: { position: "absolute", width: 96, height: 96, alignItems: "center", justifyContent: "center" },
  hubGlow: { position: "absolute", width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(139,123,255,0.35)" },
  hubCore: { width: 96, height: 96, borderRadius: 48, backgroundColor: "#1c1a40", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", padding: 8 },
  hubLabel: { color: C.text, fontWeight: "700", fontSize: 13 },
  hubCount: { color: C.muted, fontSize: 10 },
  tag: { position: "absolute", width: 140, height: 30, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tagText: { fontSize: 13, fontWeight: "600" },
  tagCount: { color: C.muted, fontWeight: "400", fontSize: 11 },
  chunk: { width: CHUNK_W, minHeight: CHUNK_H, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.borderSoft, padding: 9, paddingLeft: 12, overflow: "hidden" },
  accent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3 },
  kind: { fontSize: 9, fontWeight: "700", letterSpacing: 0.8, marginBottom: 2 },
  title: { color: C.text, fontSize: 12.5, lineHeight: 16 },
  due: { color: "#fbbf24", fontSize: 10.5, marginTop: 2 },
});
