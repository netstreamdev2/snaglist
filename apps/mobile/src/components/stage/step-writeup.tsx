import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { AiMark, SnagAvatar } from "@/components/ai-mark";
import { Icon } from "@/components/ui";
import * as Haptics from "@/lib/haptics";
import { color, font } from "@/lib/theme";
import { HEADINGS, minutesWords, type Writeup } from "@/lib/ticket-intake";
import { AI_LIME, AI_VIOLET, ByMark, GroupLabel, paper, smoke, Spinner, StepHeading, tint, type By } from "./kit";

/*
 * Step 4, the write-up: technicians fix well but write vaguely, so Snag AI
 * writes the ticket up from the notes as you arrive. Everything stays
 * editable; rewrite, shorter, fuller and undo sit above it. It says when
 * it's out of date.
 */

export const blankWriteup = (w: Writeup) => !w.wrong.trim() && !w.happening.trim() && !w.doing.some((s) => s.trim()) && !w.howLong.trim();

export function WriteupStep({
  hue,
  title,
  titleBy,
  onTitle,
  writeup,
  onWriteup,
  writing,
  error,
  aiOff,
  canWrite,
  onWrite,
  canUndo,
  onUndo,
  revealKey,
  estimateMin,
  slaMinutes,
  stale,
}: {
  hue: string;
  title: string;
  titleBy: By;
  onTitle: (v: string) => void;
  writeup: Writeup;
  onWriteup: (w: Writeup) => void;
  writing: boolean;
  error: string | null;
  aiOff: boolean;
  canWrite: boolean;
  onWrite: (style: "normal" | "shorter" | "fuller") => void;
  canUndo: boolean;
  onUndo: () => void;
  revealKey: number;
  estimateMin: number | null;
  slaMinutes: number;
  stale: string | null;
}) {
  const empty = blankWriteup(writeup);
  const set = (patch: Partial<Writeup>) => onWriteup({ ...writeup, ...patch });
  const steps = writeup.doing.length ? writeup.doing : [""];
  return (
    <View style={{ gap: 14 }}>
      <StepHeading n={4} title="The write-up" sub={aiOff ? "Write it in four short parts. Clear tickets get fixed faster." : "Snag AI writes it from your notes. Check it and change anything."} />

      {!aiOff && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Tool icon="ai" label={empty ? "Write it up" : "Rewrite"} onPress={() => onWrite("normal")} disabled={!canWrite || writing} primary={empty} />
          {!empty && <Tool label="Shorter" onPress={() => onWrite("shorter")} disabled={writing} />}
          {!empty && <Tool label="Fuller" onPress={() => onWrite("fuller")} disabled={writing} />}
          {canUndo && <Tool label="Undo" onPress={onUndo} disabled={writing} />}
        </View>
      )}

      {stale && !writing && (
        <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 16, backgroundColor: color.amberBg, borderWidth: 1, borderColor: color.amberEdge }}>
          <Icon name="Alert" size={17} color={color.amberInk} />
          <Text style={{ flex: 1, fontFamily: font.uiMedium, fontSize: 13.5, lineHeight: 18, color: color.amberInk }}>{`${stale}: the write-up may be out of date.`}</Text>
          <Pressable onPress={() => onWrite("normal")} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: color.amberInk }}>
            <Text style={{ fontFamily: font.uiBold, fontSize: 12.5, color: color.amberBg }}>Rewrite</Text>
          </Pressable>
        </Animated.View>
      )}
      {writing && !empty && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 }}>
          <Spinner size={14} tone={AI_LIME} />
          <Text style={{ fontFamily: font.uiMedium, fontSize: 13.5, color: color.onDark }}>Snag AI is rewriting it…</Text>
        </View>
      )}
      {error && !writing && <Text style={{ fontFamily: font.uiMedium, fontSize: 13, lineHeight: 18, color: "#ffb4a8", paddingHorizontal: 4 }}>{error}</Text>}
      {!canWrite && empty && <Text style={{ fontFamily: font.uiMedium, fontSize: 13.5, lineHeight: 19, color: color.onDark2, paddingHorizontal: 4 }}>Tell me what&apos;s wrong first (step 1), then I can write it up.</Text>}

      {writing && empty ? (
        <WritingCard />
      ) : (
        <View style={{ gap: 10 }}>
          <Part k={`t${revealKey}`} label="Title" by={titleBy} dim={writing}>
            <TitleInput value={title} onChange={onTitle} />
          </Part>
          <Part k={`w${revealKey}`} label={HEADINGS.wrong} dim={writing}>
            <Area value={writeup.wrong} onChange={(v) => set({ wrong: v })} placeholder="One or two lines: the fault, plainly." />
          </Part>
          <Part k={`h${revealKey}`} label={HEADINGS.happening} dim={writing}>
            <Area value={writeup.happening} onChange={(v) => set({ happening: v })} placeholder="What they see, who it affects, since when." />
          </Part>
          <Part k={`d${revealKey}`} label={HEADINGS.doing} dim={writing}>
            <View style={{ gap: 6 }}>
              {steps.map((s, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <View style={{ width: 24, height: 24, marginTop: 9, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: tint(hue, 0.14) }}>
                    <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: hue }}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Area value={s} onChange={(v) => set({ doing: steps.map((x, j) => (j === i ? v : x)) })} placeholder={i === 0 ? "First step" : "Next step"} />
                  </View>
                  {steps.length > 1 && (
                    <Pressable onPress={() => set({ doing: steps.filter((_, j) => j !== i) })} accessibilityLabel={`Remove step ${i + 1}`} hitSlop={8} style={{ marginTop: 12 }}>
                      <Icon name="Close" size={15} color={color.ink3} />
                    </Pressable>
                  )}
                </View>
              ))}
              {steps.length < 8 && (
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    set({ doing: [...steps, ""] });
                  }}
                  accessibilityRole="button"
                  style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 11, backgroundColor: tint(hue, 0.1) }}
                >
                  <Icon name="Plus" size={14} color={hue} />
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: hue }}>Add a step</Text>
                </Pressable>
              )}
            </View>
          </Part>
          <Part k={`l${revealKey}`} label={HEADINGS.howLong} dim={writing}>
            <Area value={writeup.howLong} onChange={(v) => set({ howLong: v })} placeholder="About how long it takes to fix." />
            {estimateMin ? (
              <Text style={{ fontFamily: font.uiMedium, fontSize: 12.5, lineHeight: 17, color: estimateMin > slaMinutes ? color.breach : estimateMin > slaMinutes * 0.75 ? color.risk : color.ok }}>
                {`About ${minutesWords(estimateMin)} to fix: ${estimateMin > slaMinutes ? "longer than the SLA" : estimateMin > slaMinutes * 0.75 ? "tight against the SLA" : "inside the SLA"}.`}
              </Text>
            ) : null}
          </Part>
        </View>
      )}
    </View>
  );
}

function Tool({ label, onPress, disabled, primary, icon }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean; icon?: "ai" }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        smoke,
        { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 42, paddingHorizontal: 13, borderRadius: 14, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        primary && { backgroundColor: AI_VIOLET, borderColor: tint(AI_LIME, 0.4), boxShadow: `0px 10px 20px -10px ${AI_VIOLET}` },
      ]}
    >
      {icon === "ai" && <AiMark size={16} color="#efedff" node={AI_LIME} />}
      <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.paper }}>{label}</Text>
    </Pressable>
  );
}

/** One part of the write-up on paper; while Snag AI rewrites, a scan line passes over it. */
function Part({ k, label, by, dim, children }: { k: string; label: string; by?: By; dim: boolean; children: React.ReactNode }) {
  return (
    <Animated.View key={k} entering={FadeIn.duration(240)} style={[paper, { padding: 14, gap: 8, opacity: dim ? 0.6 : 1 }]}>
      <GroupLabel right={by ? <ByMark by={by} /> : undefined}>{label}</GroupLabel>
      {children}
    </Animated.View>
  );
}

function Area({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor="#9aa39f"
      multiline
      maxLength={900}
      style={{ minHeight: 42, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: color.sand50, borderWidth: 1, borderColor: color.sand300, fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: color.ink, textAlignVertical: "top" }}
    />
  );
}

function TitleInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="A clear title, e.g. No internet at Ridgeback depot"
      placeholderTextColor="#9aa39f"
      multiline
      maxLength={140}
      style={{ minHeight: 48, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: color.sand50, borderWidth: 1, borderColor: color.sand300, fontFamily: font.display, fontSize: 19, lineHeight: 25, color: color.ink, textAlignVertical: "top" }}
    />
  );
}

/** While the first write-up is on its way: Snag AI at work over blank lines. */
function WritingCard() {
  return (
    <Animated.View entering={FadeIn.duration(240)} style={[paper, { padding: 18, gap: 16 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <SnagAvatar size={40} thinking />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.display, fontSize: 20, color: color.ink }}>Writing it up…</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>From your notes, the client&apos;s records and how this was fixed before.</Text>
        </View>
      </View>
      <View style={{ gap: 9 }}>
        {[0.92, 0.7, 0.84, 0.5, 0.76].map((w, i) => (
          <View key={i} style={{ height: 11, width: `${w * 100}%`, borderRadius: 5, backgroundColor: color.sand200 }} />
        ))}
      </View>
    </Animated.View>
  );
}
