import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import { Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { C, formatSpan, relativeTime } from "@/lib/theme";
import type { Chunk } from "@/lib/types";

type Patch = { due_at?: string | null; ends_at?: string | null; all_day?: boolean };

const withDate = (base: Date, picked: Date) =>
  new Date(picked.getFullYear(), picked.getMonth(), picked.getDate(), base.getHours(), base.getMinutes());
const withTime = (base: Date, picked: Date) =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate(), picked.getHours(), picked.getMinutes());
const nineAm = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0);

function nextHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
}

/** An end time on the start's day; one at or before the start means the next day. */
function endFor(start: Date, picked: Date) {
  const end = withTime(start, picked);
  return end <= start ? new Date(end.getTime() + 86_400_000) : end;
}

/**
 * Pick when something happens: date, time, an optional end, or all day.
 * iOS uses the compact inline pickers; Android opens the system dialogs.
 */
export function WhenEditor({ chunk, onChange }: { chunk: Chunk; onChange: (patch: Patch) => void }) {
  const start = chunk.due_at ? new Date(chunk.due_at) : null;
  const end = chunk.ends_at ? new Date(chunk.ends_at) : null;
  const ios = Platform.OS === "ios";

  const setStart = (d: Date, extra: Patch = {}) => {
    Haptics.selectionAsync();
    // Moving the start keeps the length of an event with an end.
    const ends_at = end && start ? new Date(d.getTime() + (end.getTime() - start.getTime())).toISOString() : null;
    onChange({ due_at: d.toISOString(), ends_at, ...extra });
  };

  const androidPick = (mode: "date" | "time", value: Date, then: (d: Date) => void) =>
    DateTimePickerAndroid.open({ value, mode, onValueChange: (_e, d) => then(d) });

  if (!start) {
    return (
      <Pressable
        onPress={() => {
          const base = nextHour();
          if (ios) return setStart(base, { all_day: false });
          androidPick("date", base, (d) => androidPick("time", withDate(base, d), (t) => setStart(withTime(withDate(base, d), t), { all_day: false })));
        }}
        style={s.add}
      >
        <Text style={s.addText}>📅 Add a time</Text>
      </Pressable>
    );
  }

  return (
    <View style={s.box}>
      <View style={s.row}>
        <Text style={s.span}>{formatSpan(chunk)}</Text>
        <Text style={s.muted}>{chunk.remind_status === "sent" ? "sent" : relativeTime(chunk.due_at!)}</Text>
      </View>

      <View style={s.row}>
        <Text style={s.label}>Starts</Text>
        {ios ? (
          <DateTimePicker
            value={start}
            mode={chunk.all_day ? "date" : "datetime"}
            display="compact"
            themeVariant="dark"
            minuteInterval={5}
            onValueChange={(_e, d) => setStart(chunk.all_day ? nineAm(d) : d)}
          />
        ) : (
          <View style={s.pair}>
            <Pressable onPress={() => androidPick("date", start, (d) => setStart(withDate(start, d)))} style={s.pill}>
              <Text style={s.pillText}>{start.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Text>
            </Pressable>
            {!chunk.all_day && (
              <Pressable onPress={() => androidPick("time", start, (d) => setStart(withTime(start, d)))} style={s.pill}>
                <Text style={s.pillText}>{start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {!chunk.all_day && (
        <View style={s.row}>
          <Text style={s.label}>Ends</Text>
          {end ? (
            <View style={s.pair}>
              {ios ? (
                <DateTimePicker
                  value={end}
                  mode="time"
                  display="compact"
                  themeVariant="dark"
                  minuteInterval={5}
                  onValueChange={(_e, d) => onChange({ ends_at: endFor(start, d).toISOString() })}
                />
              ) : (
                <Pressable onPress={() => androidPick("time", end, (d) => onChange({ ends_at: endFor(start, d).toISOString() }))} style={s.pill}>
                  <Text style={s.pillText}>{end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</Text>
                </Pressable>
              )}
              <Pressable onPress={() => onChange({ ends_at: null })} hitSlop={8}>
                <Text style={s.muted}>✕</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => onChange({ ends_at: new Date(start.getTime() + 3_600_000).toISOString() })} style={s.pill}>
              <Text style={s.pillText}>+ End time</Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={s.row}>
        <Text style={s.label}>All day</Text>
        <Switch
          value={chunk.all_day}
          onValueChange={(v) => {
            Haptics.selectionAsync();
            onChange({ all_day: v, due_at: nineAm(start).toISOString(), ends_at: null });
          }}
          trackColor={{ true: C.accent }}
        />
      </View>

      <Pressable onPress={() => onChange({ due_at: null, ends_at: null, all_day: false })} style={s.clear}>
        <Text style={s.muted}>Remove time</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  box: { padding: 14, borderRadius: 14, backgroundColor: "rgba(45,212,191,0.07)", borderWidth: 1, borderColor: "rgba(45,212,191,0.18)", gap: 10, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 34 },
  pair: { flexDirection: "row", alignItems: "center", gap: 8 },
  span: { color: "#2dd4bf", fontSize: 15, fontWeight: "600", flexShrink: 1 },
  label: { color: C.text2, fontSize: 15 },
  muted: { color: C.faint, fontSize: 13 },
  pill: { paddingHorizontal: 12, height: 32, borderRadius: 10, backgroundColor: C.surface2, justifyContent: "center" },
  pillText: { color: C.text, fontSize: 14 },
  add: { padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: C.border, alignItems: "center", marginTop: 4 },
  addText: { color: C.muted, fontSize: 15 },
  clear: { alignSelf: "flex-start" },
});
