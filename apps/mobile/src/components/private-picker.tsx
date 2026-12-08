import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Square } from "@/components/person-select";
import { Button, Card, Icon, T } from "@/components/ui";
import { setPrivacy, type Person } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import type { Ticket } from "@/lib/tickets";

/*
 * Who can see a ticket (2026-12-08), the phone's side of the console's
 * private-picker.tsx: everyone in the workspace, or private. A private
 * ticket opens only for whoever logged it, the people on it and the people
 * ticked here: not even other admins (the database enforces it). Calm:
 * a short fade, nothing more. Names wrap.
 */

export const LOCK = "#5b3a73";
const tint = (a: number) => `rgba(91,58,115,${a})`;

export function PrivatePicker({
  me,
  loggedBy,
  team,
  isPrivate,
  viewers,
  onChange,
  people,
  disabled = false,
}: {
  me: string;
  /** Whoever logged it (they always see it). Defaults to `me` while logging. */
  loggedBy?: string | null;
  team: string[];
  isPrivate: boolean;
  viewers: string[];
  onChange: (isPrivate: boolean, viewers: string[]) => void;
  people: Person[];
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const owner = loggedBy ?? me;
  const count = new Set([owner, ...team, ...viewers]).size;
  const admins = people.filter((p) => p.role === "admin").map((p) => p.id);
  const sees = (id: string) => id === owner || team.includes(id) || viewers.includes(id);
  const noAssigner = isPrivate && team.length === 0 && admins.length > 0 && !admins.some(sees);
  const words = q.trim().toLowerCase();
  const rows = people
    .filter((p) => p.id !== owner && (!words || `${p.name} ${p.title ?? ""}`.toLowerCase().includes(words)))
    .sort((a, b) => a.name.localeCompare(b.name));

  const option = (on: boolean, label: string, hint: string, icon: "People" | "Lock", pick: () => void) => {
    const tone = icon === "Lock" ? LOCK : color.forest700;
    return (
      <Pressable
        disabled={disabled}
        onPress={() => {
          if (on) return;
          void Haptics.selectionAsync();
          pick();
        }}
        accessibilityRole="radio"
        accessibilityState={{ checked: on, disabled }}
        accessibilityLabel={`${label}. ${hint}`}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: "row",
          gap: 9,
          padding: 11,
          borderRadius: 16,
          borderWidth: on ? 2 : 1,
          borderColor: on ? tone : "rgba(16,36,31,0.1)",
          backgroundColor: on ? "rgba(255,253,249,0.97)" : pressed ? color.sand100 : "rgba(255,255,255,0.7)",
          opacity: disabled ? 0.6 : 1,
        })}
      >
        <Icon name={icon} size={17} color={tone} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, lineHeight: 19, color: color.ink }}>{label}</Text>
          <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3 }}>{hint}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ gap: 10 }}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
        {option(!isPrivate, "Everyone", "The whole workspace", "People", () => onChange(false, []))}
        {option(isPrivate, "Private", "Only people you pick", "Lock", () => onChange(true, viewers))}
      </View>

      {isPrivate && (
        <Animated.View entering={FadeIn.duration(220)} style={{ gap: 8 }}>
          <View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: tint(0.08), borderLeftWidth: 3, borderLeftColor: LOCK }}>
            <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: LOCK }}>
              {count === 1 ? "Only you" : `${count} people`} can open it: whoever logged it, the people on it and those ticked here. Not even other admins.
            </Text>
          </View>
          {noAssigner && (
            <View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#fbf4e1", borderLeftWidth: 3, borderLeftColor: "#b45309" }}>
              <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: "#5c4510" }}>Nobody is on it yet. Tick an admin, or no one can assign it.</Text>
            </View>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(16,36,31,0.12)", backgroundColor: "rgba(255,255,255,0.8)" }}>
            <Icon name="Search" size={16} color={color.ink3} />
            <TextInput value={q} onChangeText={setQ} editable={!disabled} placeholder="Find someone" placeholderTextColor={color.ink3} accessibilityLabel="Find someone to share it with" style={{ flex: 1, fontFamily: font.ui, fontSize: 15, color: color.ink, paddingVertical: 0 }} />
          </View>
          <View style={{ gap: 6 }}>
            {rows.map((p) => {
              const onTeam = team.includes(p.id);
              const on = onTeam || viewers.includes(p.id);
              const kit = kitFor(p.id);
              return (
                <Pressable
                  key={p.id}
                  disabled={disabled || onTeam}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onChange(true, viewers.includes(p.id) ? viewers.filter((v) => v !== p.id) : [...viewers, p.id]);
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: disabled || onTeam }}
                  accessibilityLabel={`${p.name}${onTeam ? ", on it" : p.title ? `, ${p.title}` : ""}`}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    padding: 9,
                    borderRadius: 16,
                    borderWidth: on ? 1.5 : 1,
                    borderColor: on ? kit.bg : "rgba(16,36,31,0.08)",
                    backgroundColor: on ? "rgba(255,253,249,0.97)" : pressed ? color.sand100 : "rgba(255,255,255,0.7)",
                  })}
                >
                  <Square person={p} size={34} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={{ fontFamily: font.uiSemibold, fontSize: 14.5, lineHeight: 19, color: color.ink }}>{p.id === me ? `${p.name} (you)` : p.name}</Text>
                    <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.ink3 }}>{onTeam ? "On it" : p.title || "No title"}</Text>
                  </View>
                  <View style={{ width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: on ? (onTeam ? "#5e6a64" : kit.bg) : "transparent", borderWidth: on ? 0 : 1.5, borderColor: color.sand400 }}>
                    {on && <Icon name="Check" size={14} color={onTeam ? color.paper : kit.fg} strokeWidth={2.4} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

/** A small lock tag for private tickets in lists and headers. */
export function PrivateTag({ size = "small" }: { size?: "small" | "normal" }) {
  const small = size === "small";
  return (
    <View accessibilityLabel="Private ticket" style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: small ? 5 : 7, paddingVertical: small ? 1 : 3, borderRadius: small ? 6 : 8, backgroundColor: tint(0.11), borderWidth: 1, borderColor: tint(0.24) }}>
      <Icon name="Lock" size={small ? 11 : 13} color={LOCK} strokeWidth={2} />
      <Text style={{ fontFamily: font.uiBold, fontSize: small ? 10.5 : 12, color: LOCK }}>Private</Text>
    </View>
  );
}

/**
 * The ticket screen's "Who can see it" card: everyone, or the private list.
 * Whoever logged it, or an admin who can open it, changes it; the database
 * checks again.
 */
export function TicketPrivacyCard({ ticket, people, me, canEdit, onSaved }: { ticket: Ticket; people: Map<string, Person>; me: string; canEdit: boolean; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ isPrivate: ticket.private, viewers: ticket.viewers });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const team = ticket.assignees.length ? ticket.assignees : ticket.assignee ? [ticket.assignee] : [];
  const list = [...new Set([ticket.createdBy, ...team, ...ticket.viewers].filter((x): x is string => Boolean(x)))];
  const meLeft = draft.isPrivate && me !== ticket.createdBy && !team.includes(me) && !draft.viewers.includes(me);

  const save = async () => {
    setBusy(true);
    setError(null);
    const err = await setPrivacy(ticket.id, draft.isPrivate, draft.viewers);
    setBusy(false);
    void Haptics.notificationAsync(err ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (err) return setError(err);
    setEditing(false);
    onSaved();
  };

  return (
    <Card style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <T v="label">Who can see it</T>
        {canEdit && !editing && (
          <Pressable
            onPress={() => {
              setDraft({ isPrivate: ticket.private, viewers: ticket.viewers });
              setError(null);
              setEditing(true);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Change who can see it"
          >
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 13.5, color: color.forest700 }}>Change</Text>
          </Pressable>
        )}
      </View>
      {editing ? (
        <View style={{ gap: 10 }}>
          <PrivatePicker me={me} loggedBy={ticket.createdBy} team={team} isPrivate={draft.isPrivate} viewers={draft.viewers} onChange={(isPrivate, viewers) => setDraft({ isPrivate, viewers })} people={[...people.values()]} disabled={busy} />
          {meLeft && (
            <View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#fbf4e1", borderLeftWidth: 3, borderLeftColor: "#b45309" }}>
              <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: "#5c4510" }}>You aren&apos;t on the list: once saved, you won&apos;t be able to open it either.</Text>
            </View>
          )}
          {error && <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.breach }}>{error}</Text>}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} label={busy ? "Saving…" : draft.isPrivate ? "Keep it private" : "Open it to everyone"} icon="Check" disabled={busy} onPress={() => void save()} />
            <Button label="Cancel" tone="ghost" disabled={busy} onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : ticket.private ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Icon name="Lock" size={16} color={LOCK} />
            <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: LOCK }}>
              Private: only {list.length === 1 ? "this person" : `these ${list.length} people`} can open it. Not even other admins.
            </Text>
          </View>
          {list.map((id) => {
            const p = people.get(id);
            return (
              <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {p ? <Square person={p} size={30} /> : <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: color.sand200 }} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.uiSemibold, fontSize: 14, lineHeight: 19, color: color.ink }}>{p?.name ?? "Someone"}</Text>
                  <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.ink3 }}>{id === ticket.createdBy ? "Logged it" : team.includes(id) ? "On it" : "Picked"}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Icon name="People" size={16} color={color.forest700} />
          <Text style={{ flex: 1, fontFamily: font.ui, fontSize: 13.5, lineHeight: 19, color: color.ink2 }}>
            Everyone in the workspace.{canEdit ? " Make it private when it holds something confidential." : ""}
          </Text>
        </View>
      )}
    </Card>
  );
}
