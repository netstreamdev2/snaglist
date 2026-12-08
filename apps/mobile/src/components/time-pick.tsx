import { Pressable, ScrollView, Text, View } from "react-native";
import { glassInset } from "@/components/glass";
import { addDays, clockOf, dayStart, dayWord } from "@/lib/diary";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";

/*
 * Picks a day and a time without a system dialog (2026-12-08): the next
 * fortnight as day tiles, then the time stepped by 15 minutes or an hour.
 * Used by reminders on tasks and by the diary. Calm: no motion beyond the
 * press. Rounded; nothing truncated (the tiles wrap their words).
 */
export function TimePick({ valueMs, onChange, nowMs, days = 14, allDay = false, label }: { valueMs: number; onChange: (ms: number) => void; nowMs: number; days?: number; allDay?: boolean; label?: string }) {
  const today = dayStart(nowMs);
  const chosenDay = dayStart(valueMs);
  const minutesIn = Math.round((valueMs - chosenDay) / 60000);
  const setDay = (d: number) => onChange(d + minutesIn * 60000);
  const step = (mins: number) => {
    void Haptics.selectionAsync();
    // Stays on the chosen day: wraps within 00:00–23:45.
    const next = Math.min(Math.max(minutesIn + mins, 0), 23 * 60 + 45);
    onChange(chosenDay + next * 60000);
  };
  const dayTiles = Array.from({ length: days }, (_, i) => addDays(today, i));
  if (chosenDay < today && !dayTiles.includes(chosenDay)) dayTiles.unshift(chosenDay);
  if (chosenDay >= addDays(today, days) && !dayTiles.includes(chosenDay)) dayTiles.push(chosenDay);

  return (
    <View style={{ gap: 8 }} accessibilityLabel={label}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
        {dayTiles.map((d) => {
          const on = d === chosenDay;
          return (
            <Pressable
              key={d}
              onPress={() => {
                void Haptics.selectionAsync();
                setDay(d);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => ({
                minWidth: 64,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 12,
                alignItems: "center",
                backgroundColor: on ? color.forest700 : pressed ? color.sand100 : "rgba(255,255,255,0.75)",
                borderWidth: 1,
                borderColor: on ? color.forest700 : "rgba(16,36,31,0.1)",
              })}
            >
              <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, lineHeight: 17, color: on ? color.paper : color.ink }}>{dayWord(d, nowMs)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {!allDay && (
        <View style={[glassInset, { flexDirection: "row", alignItems: "center", borderRadius: 14, padding: 4, gap: 4 }]}>
          {[
            { mins: -60, text: "−1h" },
            { mins: -15, text: "−15" },
          ].map((b) => (
            <StepButton key={b.text} text={b.text} onPress={() => step(b.mins)} />
          ))}
          <Text style={{ flex: 1, textAlign: "center", fontFamily: font.monoMedium, fontSize: 22, color: color.ink }} accessibilityLiveRegion="polite">
            {clockOf(valueMs)}
          </Text>
          {[
            { mins: 15, text: "+15" },
            { mins: 60, text: "+1h" },
          ].map((b) => (
            <StepButton key={b.text} text={b.text} onPress={() => step(b.mins)} />
          ))}
        </View>
      )}
    </View>
  );
}

function StepButton({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={text.replace("−", "minus ").replace("+", "plus ")} style={({ pressed }) => ({ width: 50, height: 42, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? color.sand200 : "rgba(255,255,255,0.85)" })}>
      <Text style={{ fontFamily: font.monoMedium, fontSize: 13, color: color.forest700 }}>{text}</Text>
    </Pressable>
  );
}

/** The next whole quarter hour after `ms` (for a new entry's default time). */
export const nextQuarter = (ms: number) => Math.ceil((ms + 60_000) / 900_000) * 900_000;
