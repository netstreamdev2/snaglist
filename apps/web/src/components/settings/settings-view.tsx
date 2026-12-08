"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { addCategory, addChannel, removeCategory, saveMileageRate, saveModules, setChannelTopic, updateMyName, updateSlaMinutes, updateWorkspaceName, type SettingsResult } from "@/app/actions/settings";
import { IconArrowRight, IconAt, IconBell, IconBox, IconBriefcase, IconHardHat, IconTerminal, IconChat, IconCheck, IconClose, IconHash, IconKey, IconLock, IconMail, IconPeople, IconPlus, IconRoute, IconShield, IconSliders, IconTeam, IconTicket, IconTimer, type IconProps } from "@/components/icons";
import { usePeople } from "@/components/live/live-data";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { MODULE_INFO, type ModuleKey, type Modules } from "@/lib/modules";
import { roleLabels } from "@/lib/roles";
import { kitFor } from "@/lib/kits";
import { createClient } from "@/lib/supabase/client";

export type SettingsData = {
  me: { id: string; name: string; email: string; title: string | null; role: "admin" | "operations" | "user"; lastSignIn: string | null };
  notify: Record<string, boolean>;
  prefs: Record<string, string | boolean>;
  workspace: { id: string; name: string; slug: string; plan: string; members: number; sla: Record<string, number>; categories: string[]; channels: { id: string; name: string; topic: string | null }[]; mileageRate: number | null; modules: Modules };
  isAdmin: boolean;
  support: boolean;
};

/* ── Building blocks ──────────────────────────────────────── */

function Section({ id, icon: Icon, title, hint, children, locked }: { id: string; icon: (p: IconProps) => ReactNode; title: string; hint?: string; children: ReactNode; locked?: string }) {
  return (
    <section id={id} className="rise scroll-mt-24 border border-sand-300 bg-paper" aria-labelledby={`${id}-h`}>
      <header className="flex flex-wrap items-center gap-3 border-b border-sand-200 px-6 py-4">
        <span className="grid size-9 place-items-center bg-forest-700 text-paper">
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-h`} className="font-display text-[22px] leading-tight text-ink">
            {title}
          </h2>
          {hint && <p className="text-[13px] text-ink-3">{hint}</p>}
        </div>
        {locked && (
          <span className="flex items-center gap-1.5 border border-sand-300 bg-sand-50 px-2.5 py-1 text-[12px] text-ink-3">
            <IconLock size={13} /> {locked}
          </span>
        )}
      </header>
      <div className="divide-y divide-sand-200">{children}</div>
    </section>
  );
}

function Row({ label, hint, children, stack }: { label: string; hint?: string; children: ReactNode; stack?: boolean }) {
  return (
    <div className={cn("grid gap-3 px-6 py-4", stack ? "" : "sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center")}>
      <div className="min-w-0">
        <p className="text-[14.5px] font-semibold text-ink">{label}</p>
        {hint && <p className="mt-0.5 text-[12.5px] text-ink-3">{hint}</p>}
      </div>
      <div className={cn("min-w-0", !stack && "sm:justify-self-end")}>{children}</div>
    </div>
  );
}

/** A sharp switch: a square knob sliding across a sharp track. Never a pill. */
function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("relative h-[26px] w-12 shrink-0 border p-[3px] transition-colors disabled:opacity-50", on ? "border-forest-700 bg-forest-700" : "border-sand-400 bg-sand-200")}>
      <span className={cn("block size-[18px] transition-transform duration-200 ease-out motion-reduce:transition-none", on ? "translate-x-[22px] bg-paper" : "translate-x-0 bg-ink-3")} />
    </button>
  );
}

/** Choose one: sharp segments, the chosen one filled. */
function Segments<T extends string>({ value, options, onChange, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" className="inline-flex border border-sand-300 bg-sand-50">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={disabled} onClick={() => onChange(o.value)} className={cn("px-3.5 py-2 text-[13px] font-semibold transition-colors disabled:opacity-50", value === o.value ? "bg-forest-700 text-paper" : "text-ink-2 hover:bg-paper")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Note({ r }: { r: SettingsResult | null }) {
  if (!r) return null;
  return (
    <p role="status" className={cn("toast-in mt-2 flex items-center gap-1.5 text-[12.5px]", r.ok ? "text-forest-700" : "text-breach")}>
      {r.ok ? <IconCheck size={14} /> : <IconClose size={14} />}
      {r.ok ? r.message : r.error}
    </p>
  );
}

const field = "h-10 border border-sand-300 bg-paper px-3 text-[14px] text-ink outline-none transition-colors focus:border-forest-700 disabled:bg-sand-50 disabled:text-ink-3";
const button = "h-10 bg-forest-700 px-4 text-[13.5px] font-semibold text-paper transition-colors hover:bg-forest-800 disabled:opacity-45";

/* ── Sections ─────────────────────────────────────────────── */

/** Upload, replace or remove your profile photo (the server crops and shrinks it). */
function PhotoControls({ id, disabled }: { id: string; disabled: boolean }) {
  const router = useRouter();
  const has = Boolean(usePeople()[id]?.photo);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"up" | "off" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async (file: File) => {
    if (!file.type.startsWith("image/")) return setError("Choose a photo (JPEG, PNG, WebP or HEIC).");
    if (file.size > 15 * 1024 * 1024) return setError("That photo is too big (15 MB at most).");
    setBusy("up");
    setError(null);
    const form = new FormData();
    form.append("photo", file);
    const r = await fetch("/api/avatar", { method: "POST", body: form }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn't reach the server. Try again." }));
    setBusy(null);
    if (!r.ok) return setError(r.error ?? "That didn't work. Try again.");
    router.refresh();
  };
  const remove = async () => {
    setBusy("off");
    setError(null);
    const r = await fetch("/api/avatar", { method: "DELETE" }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn't reach the server. Try again." }));
    setBusy(null);
    if (!r.ok) return setError(r.error ?? "That didn't work. Try again.");
    router.refresh();
  };
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && void send(e.target.files[0]), (e.target.value = ""))} />
        <button type="button" disabled={disabled || busy !== null} onClick={() => input.current?.click()} className={button}>
          {busy === "up" ? "Uploading…" : has ? "Change photo" : "Add a photo"}
        </button>
        {has && (
          <button type="button" disabled={disabled || busy !== null} onClick={() => void remove()} className="h-10 border border-sand-300 px-4 text-[13.5px] font-semibold text-ink-2 transition-colors hover:bg-sand-50 disabled:opacity-45">
            {busy === "off" ? "Removing…" : "Use initials"}
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-[12.5px] text-breach">{error}</p>}
    </div>
  );
}

function Profile({ me, support }: { me: SettingsData["me"]; support: boolean }) {
  const [name, setName] = useState(me.name);
  const [res, setRes] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  const kit = kitFor(me.id);
  return (
    <Section id="profile" icon={IconPeople} title="Profile" hint="How you appear to everyone in the workspace.">
      <div className="flex flex-wrap items-center gap-5 px-6 py-5">
        <Avatar id={me.id} size={72} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[26px] leading-tight text-ink">{me.name}</p>
          <p className="mt-1 text-[13px] text-ink-3">
            {me.title ?? "No job title"} · {roleLabels[me.role]}
          </p>
          <p className="mt-2 flex items-center gap-2 text-[12.5px] text-ink-3">
            <span className="inline-flex">
              <span className="size-3.5" style={{ background: kit.bg }} />
              <span className="size-3.5" style={{ background: kit.away }} />
            </span>
            Your colour is <b className="text-ink-2">{kit.name}</b>: it&apos;s yours on every screen, so people recognise you at a glance.
          </p>
        </div>
      </div>
      <Row label="Photo" hint="A real photo of you, framed in your colour. Cropped square around your face and kept small; only people in your workspace see it.">
        <PhotoControls id={me.id} disabled={support} />
      </Row>
      <Row label="Your name" hint="Shown on tickets, in chat and on the team." stack>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setRes(await updateMyName(name)));
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={support} maxLength={80} aria-label="Your name" className={cn(field, "min-w-64 flex-1")} />
          <button disabled={support || pending || name.trim() === me.name || name.trim().length < 2} className={button}>
            {pending ? "Saving…" : "Save"}
          </button>
        </form>
        <Note r={res} />
      </Row>
      <Row label="Email" hint="You sign in with it. Ask an admin if it needs to change.">
        <span className="font-mono text-[13px] text-ink-2">{me.email}</span>
      </Row>
      <Row label="Job title and role" hint="Set by your workspace's admins. A title is a label; your role decides what you can open.">
        <span className="flex gap-2">
          <span className="border border-sand-300 bg-sand-50 px-2.5 py-1 text-[12.5px] text-ink-2">{me.title ?? "No title"}</span>
          <span className={cn("border px-2.5 py-1 text-[12.5px]", me.role === "admin" ? "border-forest-700 bg-forest-800 text-paper" : "border-sand-300 bg-sand-50 text-ink-2")}>{roleLabels[me.role]}</span>
        </span>
      </Row>
    </Section>
  );
}

const NOTIFY: { group: string; admin?: boolean; items: { key: string; icon: (p: IconProps) => ReactNode; label: string; hint: string; def: (admin: boolean) => boolean }[] }[] = [
  {
    group: "Tickets",
    items: [
      { key: "ticketAssigned", icon: IconTeam, label: "Put on a ticket", hint: "Someone adds you to a ticket", def: () => true },
      { key: "ticketUpdates", icon: IconTicket, label: "Changes to my tickets", hint: "Status, priority, photos and voice notes", def: () => true },
      { key: "ticketNew", icon: IconPlus, label: "Every new ticket", hint: "Anyone logs a ticket in the workspace", def: (a) => a },
      { key: "slaAlerts", icon: IconTimer, label: "SLA warnings", hint: "A ticket you're on is about to breach, or has (admins: any ticket)", def: () => true },
    ],
  },
  {
    group: "Chat",
    items: [
      { key: "chatDm", icon: IconChat, label: "Direct messages", hint: "Someone messages you", def: () => true },
      { key: "chatMention", icon: IconAt, label: "@mentions and @here", hint: "Someone mentions you in a channel", def: () => true },
      { key: "chatAll", icon: IconHash, label: "Every channel message", hint: "Everything in every channel", def: () => false },
    ],
  },
  {
    group: "Email",
    items: [
      { key: "emailAssigned", icon: IconMail, label: "Put on a ticket", hint: "An email with the ticket, its SLA and who's on it", def: () => true },
      { key: "emailNew", icon: IconMail, label: "Every new ticket", hint: "An email whenever anyone logs a ticket", def: (a) => a },
      { key: "emailSla", icon: IconMail, label: "SLA about to breach or breached", hint: "For tickets you're on (admins: breaches on any ticket)", def: () => true },
    ],
  },
  { group: "Admin", admin: true, items: [{ key: "support", icon: IconShield, label: "Support asking for access", hint: "Snaglist support asks to look inside", def: () => true }] },
  { group: "While Snaglist is open", items: [{ key: "popup", icon: IconBell, label: "Pop-up cards", hint: "Slide in at the top right. Off: nothing pops up while you work", def: () => true }] },
];

function Notifications({ initial, admin, me, support }: { initial: Record<string, boolean>; admin: boolean; me: string; support: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  // Live: a change on the phone shows here at once.
  useEffect(() => {
    const sb = createClient();
    const ch = sb
      .channel(`settings-notify:${me}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notification_settings", filter: `user_id=eq.${me}` }, (p) => setSaved(((p.new as { settings?: Record<string, boolean> })?.settings ?? {}) as Record<string, boolean>))
      .subscribe();
    return () => void sb.removeChannel(ch);
  }, [me]);
  const flip = async (key: string, on: boolean) => {
    const before = saved;
    setSaved({ ...saved, [key]: on });
    const { data, error } = await createClient().rpc("save_notification_settings", { _settings: { [key]: on } });
    if (error) {
      setSaved(before);
      setErr("That didn't save. Check your connection.");
    } else {
      setErr(null);
      setSaved((data as Record<string, boolean>) ?? saved);
    }
  };
  return (
    <Section id="notifications" icon={IconBell} title="Notifications" hint="The same choices as on the phone (Me → Notifications): change them in either place.">
      {NOTIFY.filter((g) => !g.admin || admin).map((g) => (
        <div key={g.group} className="px-6 py-3">
          <p className="print-label pt-1 pb-2 text-ink-3">{g.group}</p>
          <div className="divide-y divide-sand-200 border border-sand-200">
            {g.items.map((it) => {
              const on = saved[it.key] ?? it.def(admin);
              const Icon = it.icon;
              return (
                <div key={it.key} className="flex items-center gap-3 px-4 py-3">
                  <span className={cn("grid size-8 place-items-center", on ? "bg-forest-50 text-forest-700" : "bg-sand-100 text-ink-3")}>
                    <Icon size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink">{it.label}</p>
                    <p className="text-[12.5px] text-ink-3">{it.hint}</p>
                  </div>
                  <Switch on={on} disabled={support} label={`${g.group}: ${it.label}`} onChange={(v) => void flip(it.key, v)} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {err && <p className="px-6 py-3 text-[13px] text-breach">{err}</p>}
    </Section>
  );
}

function Preferences({ initial, support }: { initial: Record<string, string | boolean>; support: boolean }) {
  const [prefs, setPrefs] = useState(initial);
  const [note, setNote] = useState<SettingsResult | null>(null);
  const save = async (patch: Record<string, string | boolean>) => {
    const before = prefs;
    setPrefs({ ...prefs, ...patch });
    if (typeof patch.motion === "string") document.documentElement.dataset.motion = patch.motion;
    const { data, error } = await createClient().rpc("save_user_preferences", { _prefs: patch });
    if (error) {
      setPrefs(before);
      setNote({ ok: false, error: "That didn't save. Check your connection." });
    } else {
      setPrefs((data as Record<string, string | boolean>) ?? prefs);
      setNote({ ok: true, message: "Saved. It follows you to any browser you sign in on." });
    }
  };
  return (
    <Section id="preferences" icon={IconSliders} title="Preferences" hint="How Snaglist behaves for you.">
      <Row label="Motion" hint="Follow your device's setting, or always keep animations to a minimum here.">
        <Segments value={(prefs.motion as "system" | "reduced") ?? "system"} disabled={support} onChange={(v) => void save({ motion: v })} options={[{ value: "system", label: "Follow my device" }, { value: "reduced", label: "Always reduce" }]} />
      </Row>
      <Row label="Start page" hint="Where you land after signing in on the console.">
        <Segments
          value={(prefs.startPage as "dashboard" | "tickets" | "chat" | "mileage") ?? "dashboard"}
          disabled={support}
          onChange={(v) => void save({ startPage: v })}
          options={[
            { value: "dashboard", label: "Overview" },
            { value: "tickets", label: "All tickets" },
            { value: "chat", label: "Chat" },
            { value: "mileage", label: "Trips" },
          ]}
        />
      </Row>
      <Row label="Enter in chat" hint="Send with Enter (Shift+Enter for a new line), or start a new line with Enter and send with Ctrl+Enter.">
        <Segments value={(prefs.chatEnter as "send" | "newline") ?? "send"} disabled={support} onChange={(v) => void save({ chatEnter: v })} options={[{ value: "send", label: "Enter sends" }, { value: "newline", label: "Ctrl+Enter sends" }]} />
      </Row>
      <Row label="Time zone" hint="SLA times and every clock in Snaglist use South African time.">
        <span className="font-mono text-[13px] text-ink-2">Africa/Johannesburg (SAST)</span>
      </Row>
      {note && (
        <div className="px-6 py-2">
          <Note r={note} />
        </div>
      )}
    </Section>
  );
}

function Security({ me, support }: { me: SettingsData["me"]; support: boolean }) {
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [res, setRes] = useState<SettingsResult | null>(null);
  const [out, setOut] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  const strong = pw.length >= 10 && /[a-z]/i.test(pw) && /\d/.test(pw);
  return (
    <Section id="security" icon={IconKey} title="Security" hint="Your password and where you're signed in.">
      <Row label="Change password" hint="At least 10 characters, with letters and a number." stack>
        <form
          className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            if (pw !== again) return setRes({ ok: false, error: "The two passwords don't match." });
            start(async () => {
              const { error } = await createClient().auth.updateUser({ password: pw });
              setRes(error ? { ok: false, error: error.message.includes("different") ? "Choose a password you haven't used here before." : error.message.includes("reauthentication") ? "Sign out and in again, then change it." : "That didn't change. Try again." } : { ok: true, message: "Password changed." });
              if (!error) {
                setPw("");
                setAgain("");
              }
            });
          }}
        >
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} disabled={support} placeholder="New password" aria-label="New password" className={field} />
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} disabled={support} placeholder="Type it again" aria-label="Type the new password again" className={field} />
          <button disabled={support || pending || !strong || !again} className={button}>
            {pending ? "Changing…" : "Change"}
          </button>
        </form>
        {pw && !strong && <p className="mt-2 text-[12.5px] text-risk">Use at least 10 characters, with letters and a number.</p>}
        <Note r={res} />
      </Row>
      <Row label="Signed in elsewhere?" hint={`Signs you out on every other browser and phone. You stay signed in here.${me.lastSignIn ? ` Last sign-in: ${new Date(me.lastSignIn).toLocaleString("en-GB", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : ""}`}>
        <div>
          <button
            type="button"
            disabled={support}
            onClick={async () => {
              const { error } = await createClient().auth.signOut({ scope: "others" });
              setOut(error ? { ok: false, error: "That didn't work. Try again." } : { ok: true, message: "Signed out everywhere else." });
            }}
            className="h-10 border border-sand-300 px-4 text-[13.5px] font-semibold text-ink transition-colors hover:border-breach hover:text-breach disabled:opacity-45"
          >
            Sign out other devices
          </button>
          <Note r={out} />
        </div>
      </Row>
      <Row label="Two-step verification" hint="A code from an authenticator app at sign-in. Being added before Snaglist goes to more customers.">
        <span className="border border-dashed border-sand-400 px-2.5 py-1 text-[12.5px] text-ink-3">Coming next</span>
      </Row>
    </Section>
  );
}

const PRIORITIES = [
  { key: "immediate", label: "Immediate", color: "#b3261e" },
  { key: "urgent", label: "Urgent", color: "#c2410c" },
  { key: "high", label: "High", color: "#b45309" },
  { key: "medium", label: "Medium", color: "#1f7a4d" },
  { key: "low", label: "Low", color: "#2f5d8a" },
];
const DEFAULT_SLA: Record<string, number> = { immediate: 60, urgent: 240, high: 480, medium: 1440, low: 4320 };
const human = (m: number) => (m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `${m / 60} h` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

function SlaRow({ p, minutes, orgId, can }: { p: (typeof PRIORITIES)[number]; minutes: number; orgId: string; can: boolean }) {
  const [h, setH] = useState(String(Math.floor(minutes / 60)));
  const [m, setM] = useState(String(minutes % 60));
  const [res, setRes] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  const total = Number(h || 0) * 60 + Number(m || 0);
  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-3">
      <span className="h-8 w-1.5" style={{ background: p.color }} aria-hidden="true" />
      <span className="w-28 text-[14px] font-semibold" style={{ color: p.color }}>
        {p.label}
      </span>
      {can ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setRes(await updateSlaMinutes(orgId, p.key, total)));
          }}
        >
          <input value={h} onChange={(e) => setH(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" aria-label={`${p.label} hours`} className={cn(field, "w-16 text-right font-mono")} />
          <span className="text-[13px] text-ink-3">h</span>
          <input value={m} onChange={(e) => setM(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" aria-label={`${p.label} minutes`} className={cn(field, "w-14 text-right font-mono")} />
          <span className="text-[13px] text-ink-3">min</span>
          <button disabled={pending || total === minutes || total < 15} className={cn(button, "h-9 px-3")}>
            {pending ? "…" : "Save"}
          </button>
        </form>
      ) : (
        <span className="font-mono text-[14px] text-ink">{human(minutes)}</span>
      )}
      <span className="ml-auto text-[12.5px] text-ink-3">{human(total >= 15 ? total : minutes)}</span>
      {res && (
        <div className="w-full">
          <Note r={res} />
        </div>
      )}
    </div>
  );
}

function Workspace({ ws, can, support }: { ws: SettingsData["workspace"]; can: boolean; support: boolean }) {
  const [name, setName] = useState(ws.name);
  const [nameRes, setNameRes] = useState<SettingsResult | null>(null);
  const [cat, setCat] = useState("");
  const [catRes, setCatRes] = useState<SettingsResult | null>(null);
  const [chan, setChan] = useState("");
  const [chanTopic, setChanTopic] = useState("");
  const [chanRes, setChanRes] = useState<SettingsResult | null>(null);
  const [rate, setRate] = useState(ws.mileageRate === null ? "" : String(ws.mileageRate));
  const [rateRes, setRateRes] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  const locked = support ? "Support view: read only" : can ? undefined : "Admins change these";

  return (
    <>
      <Section id="workspace" icon={IconSliders} title="Workspace" hint={`${ws.members} people · ${ws.plan} plan`} locked={locked}>
        <Row label="Workspace name" hint="Shown to everyone, and on emails and exports." stack>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => setNameRes(await updateWorkspaceName(ws.id, name)));
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} disabled={!can} maxLength={80} aria-label="Workspace name" className={cn(field, "min-w-64 flex-1")} />
            {can && (
              <button disabled={pending || name.trim() === ws.name || name.trim().length < 2} className={button}>
                Save
              </button>
            )}
          </form>
          <Note r={nameRes} />
        </Row>
        <Row label="Web address" hint="Fixed when the workspace was made.">
          <span className="font-mono text-[13px] text-ink-2">{ws.slug}</span>
        </Row>
        <Row label="People, roles and access" hint="Invite people, set Admin or User and job titles, mark management titles, and open or end Snaglist support access.">
          <Link href="/administration" className="flex h-10 items-center gap-2 border border-sand-300 px-4 text-[13.5px] font-semibold text-forest-700 hover:bg-sand-50">
            Administration <IconArrowRight size={15} />
          </Link>
        </Row>
      </Section>

      <Features ws={ws} can={can} locked={locked} />

      <Section id="sla" icon={IconTimer} title="SLA times" hint="How long each priority has, from the moment a ticket is logged. Waiting on a third party pauses the clock." locked={locked}>
        {PRIORITIES.map((p) => (
          <SlaRow key={p.key} p={p} minutes={ws.sla[p.key] ?? DEFAULT_SLA[p.key]!} orgId={ws.id} can={can} />
        ))}
        <p className="px-6 py-3 text-[12.5px] text-ink-3">Warnings go out in the last quarter of the time (between 15 minutes and an hour before it&apos;s due), and again if it breaches.</p>
      </Section>

      <Section id="categories" icon={IconTicket} title="Ticket categories" hint="The list people pick from when they log a ticket." locked={locked}>
        <div className="flex flex-wrap gap-2 px-6 py-4">
          {ws.categories.map((c) => (
            <span key={c} className="inline-flex h-9 items-center gap-2 border border-sand-300 bg-sand-50 pl-3 text-[13.5px] text-ink">
              {c}
              {can ? (
                <button type="button" aria-label={`Remove ${c}`} title="Remove (only if no ticket uses it)" onClick={() => start(async () => setCatRes(await removeCategory(ws.id, c)))} className="grid h-full w-8 place-items-center border-l border-sand-300 text-ink-3 hover:bg-[#fbe9e6] hover:text-breach">
                  <IconClose size={13} />
                </button>
              ) : (
                <span className="pr-3" />
              )}
            </span>
          ))}
        </div>
        {can && (
          <div className="px-6 py-4">
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await addCategory(ws.id, cat);
                  setCatRes(r);
                  if (r.ok) setCat("");
                });
              }}
            >
              <input value={cat} onChange={(e) => setCat(e.target.value)} maxLength={60} placeholder="New category, e.g. Network outage" aria-label="New category" className={cn(field, "min-w-64 flex-1")} />
              <button disabled={pending || cat.trim().length < 2} className={button}>
                <span className="flex items-center gap-1.5">
                  <IconPlus size={15} /> Add
                </span>
              </button>
            </form>
            <Note r={catRes} />
          </div>
        )}
      </Section>

      <Section id="channels" icon={IconHash} title="Chat channels" hint="Channels everyone in the workspace can read. Direct messages are private and never listed here." locked={locked}>
        {ws.channels.map((c) => (
          <ChannelRow key={c.id} orgId={ws.id} c={c} can={can} />
        ))}
        {can && (
          <div className="px-6 py-4">
            <form
              className="grid gap-2 sm:grid-cols-[180px_1fr_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await addChannel(ws.id, chan, chanTopic);
                  setChanRes(r);
                  if (r.ok) {
                    setChan("");
                    setChanTopic("");
                  }
                });
              }}
            >
              <label className={cn(field, "flex items-center gap-1 px-2")}>
                <span className="text-ink-3">#</span>
                <input value={chan} onChange={(e) => setChan(e.target.value)} maxLength={30} placeholder="new-channel" aria-label="Channel name" className="h-full min-w-0 flex-1 bg-transparent outline-none" />
              </label>
              <input value={chanTopic} onChange={(e) => setChanTopic(e.target.value)} maxLength={160} placeholder="What it's for (optional)" aria-label="Channel topic" className={field} />
              <button disabled={pending || chan.trim().length < 2} className={button}>
                <span className="flex items-center gap-1.5">
                  <IconPlus size={15} /> Open channel
                </span>
              </button>
            </form>
            <Note r={chanRes} />
          </div>
        )}
      </Section>

      <Section id="mileage" icon={IconRoute} title="Mileage claims" hint="The rate paid per kilometre. Trips & mileage and the Excel and PDF exports show the amount." locked={locked}>
        <Row label="Rate per km" hint="For example SARS's rate for the year. Leave empty to show kilometres only.">
          <div>
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => setRateRes(await saveMileageRate(ws.id, rate.trim() === "" ? null : rate)));
              }}
            >
              <span className={cn(field, "flex w-36 items-center gap-1 px-2")}>
                <span className="text-ink-3">R</span>
                <input value={rate} onChange={(e) => setRate(e.target.value.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 6))} disabled={!can} inputMode="decimal" placeholder="0.00" aria-label="Rand per kilometre" className="h-full min-w-0 flex-1 bg-transparent text-right font-mono outline-none" />
                <span className="text-[12px] text-ink-3">/km</span>
              </span>
              {can && (
                <button disabled={pending || rate === (ws.mileageRate === null ? "" : String(ws.mileageRate))} className={button}>
                  Save
                </button>
              )}
            </form>
            <Note r={rateRes} />
          </div>
        </Row>
      </Section>
    </>
  );
}

const MODULE_ICON: Partial<Record<ModuleKey, (p: IconProps) => ReactNode>> = { field: IconHardHat, dev: IconTerminal, sales: IconBriefcase, operations: IconBox };

/** Whole areas on or off for the workspace (2026-12-08): off hides them for everyone; nothing is deleted. */
function Features({ ws, can, locked }: { ws: SettingsData["workspace"]; can: boolean; locked?: string }) {
  const router = useRouter();
  const [mods, setMods] = useState<Modules>(ws.modules);
  const [res, setRes] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  const flip = (k: ModuleKey, on: boolean) => {
    setMods((m) => ({ ...m, [k]: on }));
    start(async () => {
      const r = await saveModules(ws.id, { [k]: on });
      setRes(r);
      if (r.ok) router.refresh();
      else setMods((m) => ({ ...m, [k]: !on }));
    });
  };
  return (
    <Section id="features" icon={IconSliders} title="Features" hint="Switch off what this workspace doesn't use: it disappears from the menu, the desks and the phone for everyone. Nothing is deleted; switch it back on and it's all there." locked={locked}>
      <div className="px-6 py-3">
        <div className="divide-y divide-sand-200 border border-sand-200">
          {MODULE_INFO.filter((x) => MODULE_ICON[x.key]).map((x) => {
            const Icon = MODULE_ICON[x.key]!;
            const on = mods[x.key];
            return (
              <div key={x.key} className="flex items-center gap-3 px-4 py-3">
                <span className={cn("grid size-8 place-items-center", on ? "bg-forest-50 text-forest-700" : "bg-sand-100 text-ink-3")}>
                  <Icon size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-ink">{x.label}</p>
                  <p className="text-[12.5px] text-ink-3">{x.blurb}</p>
                </div>
                <Switch on={on} disabled={!can || pending} label={x.label} onChange={(v) => flip(x.key, v)} />
              </div>
            );
          })}
        </div>
        <Note r={res} />
      </div>
    </Section>
  );
}

function ChannelRow({ orgId, c, can }: { orgId: string; c: { id: string; name: string; topic: string | null }; can: boolean }) {
  const [topic, setTopic] = useState(c.topic ?? "");
  const [res, setRes] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-3">
      <span className="flex w-36 items-center gap-1.5 text-[14px] font-semibold text-ink">
        <IconHash size={15} className="text-forest-700" />
        {c.name}
      </span>
      {can ? (
        <form
          className="flex min-w-64 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setRes(await setChannelTopic(orgId, c.id, topic)));
          }}
        >
          <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={160} placeholder="Topic" aria-label={`Topic for #${c.name}`} className={cn(field, "flex-1")} />
          <button disabled={pending || topic === (c.topic ?? "")} className={cn(button, "px-3")}>
            Save
          </button>
        </form>
      ) : (
        <span className="text-[13px] text-ink-3">{c.topic ?? "No topic"}</span>
      )}
      {res && (
        <div className="w-full">
          <Note r={res} />
        </div>
      )}
    </div>
  );
}

/* ── The page ─────────────────────────────────────────────── */

export function SettingsView({ data }: { data: SettingsData }) {
  const personal = [
    { id: "profile", label: "Profile" },
    { id: "notifications", label: "Notifications" },
    { id: "preferences", label: "Preferences" },
    { id: "security", label: "Security" },
  ];
  const work = [
    { id: "workspace", label: "Workspace" },
    { id: "sla", label: "SLA times" },
    { id: "categories", label: "Categories" },
    { id: "channels", label: "Chat channels" },
    { id: "mileage", label: "Mileage claims" },
  ];
  // Workspace settings are for the people who run it: admins (and Snaglist support, read only). Everyone else doesn't see them.
  const showWork = data.isAdmin || data.support;
  const [here, setHere] = useState("profile");
  useEffect(() => {
    const els = [...personal, ...work].map((s) => document.getElementById(s.id)).filter((x): x is HTMLElement => Boolean(x));
    const io = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setHere(top.target.id);
    }, { rootMargin: "-20% 0px -65% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the sections are fixed
  }, []);

  const nav = (items: { id: string; label: string }[]) =>
    items.map((s) => (
      <a key={s.id} href={`#${s.id}`} aria-current={here === s.id ? "true" : undefined} className={cn("relative block py-1.5 pl-4 text-[14px] transition-colors", here === s.id ? "font-semibold text-forest-800" : "text-ink-3 hover:text-ink")}>
        <span aria-hidden="true" className={cn("absolute top-1 bottom-1 left-0 w-[3px] transition-colors", here === s.id ? "bg-forest-700" : "bg-transparent")} />
        {s.label}
      </a>
    ));

  return (
    <div className="mx-auto w-full max-w-6xl px-1 py-2">
      <header className="rise mb-8">
        <p className="print-label text-ink-3">{data.workspace.name}</p>
        <h1 className="font-display mt-2 text-[44px] leading-none tracking-[-0.02em] text-ink">
          Settings<em className="text-forest-700">.</em>
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] text-ink-2">{data.support ? "You're viewing this workspace as Snaglist support: everything here is read only." : data.isAdmin ? "Your own settings, and the workspace's: you're an admin, so you can change both." : "Your own settings. Your workspace's admins look after the workspace's."}</p>
      </header>
      <div className="grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-24 lg:self-start">
          {!data.support && (
            <>
              <p className="print-label mb-2 text-ink-3">You</p>
              {nav(personal)}
            </>
          )}
          {showWork && (
            <>
              <p className="print-label mt-6 mb-2 text-ink-3">Workspace</p>
              {nav(work)}
            </>
          )}
        </nav>
        <div className="grid gap-6">
          {!data.support && (
            <>
              <Profile me={data.me} support={data.support} />
              <Notifications initial={data.notify} admin={data.me.role === "admin"} me={data.me.id} support={data.support} />
              <Preferences initial={data.prefs} support={data.support} />
              <Security me={data.me} support={data.support} />
            </>
          )}
          {showWork && <Workspace ws={data.workspace} can={data.isAdmin} support={data.support} />}
        </div>
      </div>
    </div>
  );
}
