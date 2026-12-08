import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SquareSwitch } from "@/components/notify-settings";
import { PinPad } from "@/components/pin-pad";
import { Button, Icon } from "@/components/ui";
import { checkPin, closeLock, confirmOwner, MAX_MISSES, removePin, savePin, setAway, setBiometrics, useLock, weakPin } from "@/lib/app-lock";
import * as Haptics from "@/lib/haptics";
import type { Kit } from "@/lib/kits";
import { color, font } from "@/lib/theme";

type Job = "set" | "change" | "remove" | "only";
type Note = { ok: boolean; text: string } | null;

const DONE: Record<Job, string> = {
  set: "Your PIN is set.",
  change: "Your PIN is changed.",
  remove: "PIN removed. Your phone's own lock opens Snaglist.",
  only: "Your PIN is set, and it's now the only way in.",
};

/** Choosing, changing or removing the Snaglist PIN, on the same keypad that unlocks the app. */
function PinScreen({ job, kit, onClose }: { job: Job; kit: Kit; onClose: (n: Note) => void }) {
  const insets = useSafeAreaInsets();
  const { misses } = useLock();
  const [step, setStep] = useState<"current" | "new" | "again">(job === "change" || job === "remove" ? "current" : "new");
  const [first, setFirst] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const out = step === "current" && misses >= MAX_MISSES;

  const go = (next: typeof step, text: string | null = null) =>
    setTimeout(() => {
      setStep(next);
      setNote(text);
    }, 260);
  const finish = async (saved: boolean) => {
    const ok = saved && (job !== "only" || (await setBiometrics(false)));
    setTimeout(() => onClose(ok ? { ok, text: DONE[job] } : { ok, text: "Your phone didn't save that. Try again." }), 320);
  };

  const onPin = (pin: string) => {
    if (step === "current") {
      if (!checkPin(pin)) {
        setNote("That's not your PIN.");
        return false;
      }
      if (job === "remove") void finish(removePin());
      else go("new");
      return true;
    }
    if (step === "new") {
      if (weakPin(pin)) {
        setNote("That one's easy to guess. Choose another.");
        return false;
      }
      setFirst(pin);
      go("again");
      return true;
    }
    if (pin !== first) {
      go("new", "Those two didn't match. Choose your PIN again.");
      return false;
    }
    void finish(savePin(pin));
    return true;
  };

  const title = { current: "Your PIN now", new: job === "change" ? "Your new PIN" : "Choose a PIN", again: "Once more" }[step];
  const hint = out
    ? "Too many tries. Sign out and back in with your password to choose a new one."
    : (note ?? { current: job === "remove" ? "Enter it to remove it." : "Enter it to change it.", new: "Four digits, kept only on this phone.", again: "Enter the same PIN again." }[step]);

  return (
    <View style={{ flex: 1, backgroundColor: color.forest900, paddingTop: insets.top + 14, paddingBottom: insets.bottom + 24, paddingHorizontal: 24, justifyContent: "space-between" }}>
      <Pressable onPress={() => onClose(null)} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={10} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(236,228,211,0.2)", borderRadius: 14 }}>
        <Icon name="Close" size={20} color={color.onDark} />
      </Pressable>
      <View style={{ alignItems: "center", gap: 8 }}>
        <Text style={{ fontFamily: font.display, fontSize: 32, lineHeight: 38, color: color.paper }}>{title}</Text>
        <Text accessibilityLiveRegion="polite" style={{ minHeight: 40, fontFamily: font.ui, fontSize: 14.5, lineHeight: 20, textAlign: "center", color: note || out ? color.sand400 : color.onDark2 }}>
          {hint}
        </Text>
      </View>
      <PinPad key={step} kit={kit} onPin={onPin} disabled={out} />
    </View>
  );
}

function Row({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.sand200 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>{label}</Text>
        <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3, marginTop: 1 }}>{hint}</Text>
      </View>
      {children}
    </View>
  );
}

/** Settings → App lock: fingerprint or face, the Snaglist PIN, and how soon it locks. */
export function LockSettings({ kit }: { kit: Kit }) {
  const lock = useLock();
  const [job, setJob] = useState<Job | null>(null);
  const [note, setNote] = useState<Note>(null);
  const hasPin = lock.pin !== null;

  const start = async (next: Job) => {
    setNote(null);
    // The first PIN: the phone checks who's asking. After that, the PIN itself does.
    if (hasPin || (await confirmOwner())) setJob(next);
  };
  const toggle = async () => {
    setNote(null);
    if (lock.biometrics && !hasPin) return start("only");
    const on = !lock.biometrics;
    const ok = await setBiometrics(on);
    void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    setNote(ok ? { ok, text: on ? "Fingerprint or face is on." : "Only your PIN opens Snaglist now." } : { ok, text: "Not turned on. Check your phone has a fingerprint or face set up." });
  };

  return (
    <View>
      <Pressable onPress={() => void toggle()} accessibilityRole="switch" accessibilityLabel="Fingerprint or face" accessibilityState={{ checked: lock.biometrics }} style={({ pressed }) => pressed && { backgroundColor: color.sand50 }}>
        <Row label="Fingerprint or face" hint={!lock.biometrics ? "Off. Only your PIN opens Snaglist." : hasPin ? "On. Your PIN works too." : "On. Your phone's own PIN works too. Turn it off to use a Snaglist PIN only."}>
          <SquareSwitch on={lock.biometrics} />
        </Row>
      </Pressable>
      <Row label="Snaglist PIN" hint={hasPin ? "Set. It's kept only on this phone." : "Four digits just for Snaglist."}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {hasPin && <Small label="Remove" quiet onPress={() => void start("remove")} />}
          <Small label={hasPin ? "Change" : "Set a PIN"} onPress={() => void start(hasPin ? "change" : "set")} />
        </View>
      </Row>
      <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
        <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, color: color.ink }}>Lock after you leave the app for</Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", borderWidth: 1, borderColor: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,253,249,0.55)", borderRadius: 16, overflow: "hidden" }}>
          {[1, 5, 15].map((m) => {
            const on = lock.awayMin === m;
            return (
              <Pressable key={m} onPress={() => (void Haptics.selectionAsync(), setAway(m))} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flex: 1, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: on ? color.forest700 : "transparent", borderRadius: 12 }}>
                <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: on ? color.paper : color.ink2 }}>{m} min</Text>
              </Pressable>
            );
          })}
        </View>
        {note && <Text accessibilityLiveRegion="polite" style={{ fontFamily: font.uiMedium, fontSize: 12.5, color: note.ok ? color.forest700 : color.breach }}>{note.ok ? `✓ ${note.text}` : note.text}</Text>}
        <Button label="Lock now" icon="Lock" tone="ghost" onPress={closeLock} />
      </View>
      <Modal visible={job !== null} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setJob(null)}>
        {job && (
          <PinScreen
            job={job}
            kit={kit}
            onClose={(n) => {
              setJob(null);
              setNote(n);
            }}
          />
        )}
      </Modal>
    </View>
  );
}

function Small({ label, quiet, onPress }: { label: string; quiet?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ height: 42, paddingHorizontal: 13, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: quiet ? color.sand300 : color.forest700, backgroundColor: quiet ? color.sand50 : color.forest700, borderRadius: 12 }, pressed && { opacity: 0.85 }]}>
      <Text style={{ fontFamily: font.uiBold, fontSize: 13.5, color: quiet ? color.ink2 : color.paper }}>{label}</Text>
    </Pressable>
  );
}
