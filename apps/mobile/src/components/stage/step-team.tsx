import { useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { Square } from "@/components/person-select";
import { PrivatePicker } from "@/components/private-picker";
import { Icon } from "@/components/ui";
import type { Person } from "@/lib/data";
import * as Haptics from "@/lib/haptics";
import { kitFor } from "@/lib/kits";
import { color, font } from "@/lib/theme";
import type { Desk } from "@/lib/ticket-intake";
import { AI_LIME, AI_VIOLET, ByMark, Choice, GroupLabel, paper, StepHeading, tint, type By, type ViewInstance } from "./kit";

/*
 * Step 5, who's on it: the category, then the team. Admins put anyone on
 * it (Suggested = the least busy person whose job title fits the desk,
 * outlined in Snag AI's violet); the first one picked leads, tap Lead to change it.
 * Everyone else may put themselves on it, or leave it for an admin.
 */

const FITS: Record<Desk, RegExp> = { support: /support|service desk|help ?desk/i, field: /technician|field/i, dev: /develop|programmer/i };
const MAX_TEAM = 12;

export function suggestedFor(desk: Desk, people: Person[], load: Map<string, number>): Person | null {
  const fitting = people.filter((p) => FITS[desk].test(p.title ?? ""));
  return (fitting.length ? fitting : people).reduce<Person | null>((best, p) => (!best || (load.get(p.id) ?? 0) < (load.get(best.id) ?? 0) ? p : best), null);
}

export function TeamStep({
  desk,
  hue,
  categories,
  category,
  categoryBy,
  onCategory,
  isAdmin,
  me,
  people,
  load,
  team,
  lead,
  onTeam,
  isPrivate,
  viewers,
  onPrivacy,
}: {
  desk: Desk;
  hue: string;
  categories: string[];
  category: string | null;
  categoryBy: By;
  onCategory: (c: string | null, from: ViewInstance | null) => void;
  isAdmin: boolean;
  me: string;
  people: Person[];
  load: Map<string, number>;
  team: string[];
  lead: string | null;
  onTeam: (team: string[], lead: string | null, from: ViewInstance | null) => void;
  isPrivate: boolean;
  viewers: string[];
  onPrivacy: (isPrivate: boolean, viewers: string[]) => void;
}) {
  const suggested = isAdmin ? suggestedFor(desk, people, load) : null;
  const rows = isAdmin
    ? [...people].sort((a, b) => (a.id === suggested?.id ? -1 : b.id === suggested?.id ? 1 : Number(FITS[desk].test(b.title ?? "")) - Number(FITS[desk].test(a.title ?? "")) || (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.name.localeCompare(b.name)))
    : people.filter((p) => p.id === me);
  const toggle = (id: string, from: ViewInstance | null) => {
    if (team.includes(id)) {
      const t = team.filter((x) => x !== id);
      onTeam(t, lead === id ? (t[0] ?? null) : lead, null);
    } else if (team.length < MAX_TEAM) onTeam([...team, id], lead ?? id, from);
  };
  return (
    <View style={{ gap: 14 }}>
      <StepHeading n={5} title="Who's on it?" sub={isAdmin ? "The category, then the team. The first one you pick leads." : "The category. Put yourself on it, or leave it for an admin to assign."} />

      <View style={[paper, { padding: 14, gap: 10 }]}>
        <GroupLabel right={<ByMark by={categoryBy} />}>Category</GroupLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {categories.map((c) => (
            <Choice key={c} style={{ width: "48.5%" }} compact label={c} on={category === c} by={category === c ? categoryBy : null} hue={hue} onPress={(v) => onCategory(category === c ? null : c, v)} />
          ))}
        </View>
      </View>

      <View style={[paper, { padding: 14, gap: 10 }]}>
        <GroupLabel right={team.length ? <Text style={{ fontFamily: font.monoMedium, fontSize: 11, color: hue }}>{`${team.length} on it`}</Text> : undefined}>{isAdmin ? "The team" : "You"}</GroupLabel>
        <View style={{ gap: 6 }}>
          {rows.map((p) => (
            <PersonRow key={p.id} p={p} hue={hue} desk={desk} on={team.includes(p.id)} isLead={lead === p.id} suggested={p.id === suggested?.id && !team.length} load={load.get(p.id) ?? 0} onToggle={(v) => toggle(p.id, v)} onLead={() => onTeam(team, p.id, null)} canLead={isAdmin && team.length > 1} me={p.id === me} />
          ))}
        </View>
        {!isAdmin && <Text style={{ fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.ink3 }}>An admin assigns everyone else. Leave it empty and the admins get it to assign.</Text>}
      </View>

      <View style={[paper, { padding: 14, gap: 10 }]}>
        <GroupLabel>Who can see it</GroupLabel>
        <PrivatePicker me={me} team={team} isPrivate={isPrivate} viewers={viewers} onChange={onPrivacy} people={people} />
      </View>
    </View>
  );
}

function PersonRow({ p, hue, desk, on, isLead, suggested, load, onToggle, onLead, canLead, me }: { p: Person; hue: string; desk: Desk; on: boolean; isLead: boolean; suggested: boolean; load: number; onToggle: (v: ViewInstance | null) => void; onLead: () => void; canLead: boolean; me: boolean }) {
  const ref = useRef<ViewInstance>(null);
  const kit = kitFor(p.id);
  const fits = FITS[desk].test(p.title ?? "");
  return (
    <View>
      <Pressable
        ref={ref}
        onPress={() => {
          void Haptics.selectionAsync();
          onToggle(ref.current);
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${p.name}${p.title ? `, ${p.title}` : ""}. ${load} open.${suggested ? " Suggested." : ""}`}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 10,
          borderRadius: 18,
          overflow: "hidden",
          backgroundColor: on ? tint(kit.bg, 0.1) : pressed ? color.sand100 : "rgba(255,255,255,0.7)",
          borderWidth: on ? 2 : 1,
          borderColor: on ? kit.bg : suggested ? tint(AI_VIOLET, 0.55) : "rgba(16,36,31,0.08)",
        })}
      >
        {/* The person's kit as a slanted band down the left */}
        <View style={{ position: "absolute", left: -16, top: -10, bottom: -10, width: 26, backgroundColor: kit.bg, transform: [{ skewX: "-12deg" }], opacity: on ? 1 : 0.85 }} />
        <View style={{ width: 8 }} />
        <Square person={p} size={40} />
        <View style={{ flex: 1, gap: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <Text style={{ fontFamily: font.uiSemibold, fontSize: 15, lineHeight: 20, color: color.ink }}>{me ? `${p.name} (you)` : p.name}</Text>
            {suggested && (
              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: AI_VIOLET }}>
                <Text style={{ fontFamily: font.uiBold, fontSize: 10.5, color: AI_LIME }}>SUGGESTED</Text>
              </View>
            )}
          </View>
          <Text style={{ fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: fits ? hue : color.ink3 }}>{[p.title, load ? `${load} open` : "Nothing open"].filter(Boolean).join(" · ")}</Text>
        </View>
        {on && isLead && (
          <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: kit.bg }}>
            <Text style={{ fontFamily: font.uiBold, fontSize: 11, color: kit.fg }}>LEAD</Text>
          </View>
        )}
        {on && !isLead && canLead && (
          <Pressable onPress={onLead} accessibilityRole="button" accessibilityLabel={`Make ${p.name} the lead`} hitSlop={6} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: kit.bg }}>
            <Text style={{ fontFamily: font.uiBold, fontSize: 11, color: kit.bg }}>Lead</Text>
          </Pressable>
        )}
        <View style={{ width: 26, height: 26, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: on ? kit.bg : "transparent", borderWidth: on ? 0 : 1.5, borderColor: color.sand400 }}>
          {on && <Icon name="Check" size={15} color={kit.fg} strokeWidth={2.4} />}
        </View>
      </Pressable>
    </View>
  );
}

