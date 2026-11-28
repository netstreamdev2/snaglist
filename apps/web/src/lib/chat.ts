/**
 * Demo chat for the organisation: channels and direct messages.
 * Messages are plain text with tokens the UI turns into chips:
 *   @Firstname   a person      @SNG-1036 / @DEV-208   a ticket or dev item
 *   @here        everyone in the conversation
 * Real chat will live in Supabase (Realtime) with push to the phone app.
 */
import { technicians } from "./team";

export type Reaction = { emoji: string; by: string[] };
export type Message = {
  id: string;
  /** Person id, or "system" for command results and bots */
  author: string;
  day: "Yesterday" | "Today";
  at: string;
  text: string;
  reactions?: Reaction[];
};

export type Conversation = {
  id: string;
  kind: "channel" | "dm";
  name: string;
  topic?: string;
  /** Person ids; "all" means everyone in the organisation */
  members: string[] | "all";
  unread: number;
};

export const everyone = ["u-lerato", "u-naledi", "u-thandi", "u-jonah", "u-sipho", "u-mpho", "u-ruth", "u-tom", "u-john", "u-chris", "u-anika", "u-kabelo"];

export const conversations: Conversation[] = [
  { id: "c-general", kind: "channel", name: "general", topic: "Everyone at Netstream. Announcements and the day's big calls.", members: "all", unread: 2 },
  { id: "c-field", kind: "channel", name: "field-team", topic: "Who's heading where, parts, access notes and sign-offs.", members: ["u-naledi", "u-lerato", "u-jonah", "u-sipho", "u-mpho", "u-ruth", "u-tom", "u-john"], unread: 3 },
  { id: "c-support", kind: "channel", name: "support-desk", topic: "Customer calls in progress and handovers.", members: ["u-naledi", "u-lerato", "u-thandi", "u-chris"], unread: 0 },
  { id: "c-dev", kind: "channel", name: "dev", topic: "Pull requests, reviews, CI and releases.", members: ["u-chris", "u-anika", "u-kabelo", "u-lerato"], unread: 1 },
  { id: "c-ops", kind: "channel", name: "ops-admins", topic: "Operations admins: SLAs, escalations and planning.", members: ["u-lerato", "u-naledi"], unread: 0 },
  { id: "dm-u-jonah", kind: "dm", name: "Jonah Keller", members: ["u-jonah"], unread: 1 },
  { id: "dm-u-chris", kind: "dm", name: "Chris Botha", members: ["u-chris"], unread: 0 },
  { id: "dm-u-thandi", kind: "dm", name: "Thandi Nkosi", members: ["u-thandi"], unread: 0 },
];

let n = 0;
const m = (author: string, day: Message["day"], at: string, text: string, reactions?: Reaction[]): Message => ({ id: `m${++n}`, author, day, at, text, reactions });

export const seedMessages: Record<string, Message[]> = {
  "c-general": [
    m("u-lerato", "Yesterday", "16:40", "Reminder: v1.8.0 goes out Thursday at 10:00. SLA pause for third-party waits is in it. Thanks @Chris and @Anika.", [{ emoji: "🎉", by: ["u-naledi", "u-thandi", "u-sipho"] }]),
    m("u-naledi", "Today", "08:05", "Morning all. Five field jobs today, and @SNG-1036 at Marula Hotel is our tightest SLA."),
    m("u-lerato", "Today", "12:31", "Marula Hotel lines are a Gold contract, so let's not miss this one. @Jonah, shout if you need a second pair of hands.", [{ emoji: "👍", by: ["u-jonah"] }]),
    m("u-naledi", "Today", "13:15", "Brightside Dental phones are down too: @SNG-1042. @Thandi is on it remotely."),
  ],
  "c-field": [
    m("u-sipho", "Today", "09:41", "AP-07 is up in the admin block at Summit College. Customer signed off @SNG-1032.", [{ emoji: "✅", by: ["u-naledi"] }]),
    m("u-ruth", "Today", "10:31", "Larch Medical firewall rule patched. Heading back to base."),
    m("u-mpho", "Today", "10:52", "On site at Fenwick & Co. Two workstations to set up, about an hour."),
    m("system", "Today", "11:05", "@Jonah set @SNG-1036 to On the way · 18 km from Brightside Dental"),
    m("u-jonah", "Today", "11:07", "Leaving now. Traffic on the N1 is slow, ETA about 30 minutes."),
    m("u-tom", "Today", "12:50", "Picking up the replacement switch for @SNG-1041 before Oakridge at 13:30."),
  ],
  "c-support": [
    m("u-thandi", "Today", "13:14", "Brightside PBX rebooted after a power dip and lost its trunk config. Restoring from last night's backup now. @SNG-1042"),
    m("u-naledi", "Today", "13:16", "Thanks. If it needs a site visit, @Sipho is free since 09:40."),
    m("u-thandi", "Today", "13:40", "Openserve says a technician for @SNG-1040 is booked for tomorrow morning. Clock is paused till then."),
  ],
  "c-dev": [
    m("u-chris", "Today", "10:12", "@Anika PR #482 for @SNG-1039 is ready for you. Streams the export in pages; tested with 40k rows."),
    m("u-anika", "Today", "10:30", "Looking now 👀"),
    m("system", "Today", "11:02", "Checks passed on PR #484 for @DEV-208 · Approved by @Anika"),
    m("u-kabelo", "Today", "11:48", "Picking up @DEV-215 after lunch. Staging gets Postgres 17 tonight."),
    m("u-anika", "Today", "12:20", "Map pin overlap fix still fails CI on the cluster test. @DEV-211, will look after the review."),
  ],
  "c-ops": [
    m("u-lerato", "Today", "12:28", "@SNG-1036 is within 45 minutes of its SLA. Escalating to me if Jonah isn't on site by 13:30."),
    m("u-naledi", "Today", "12:29", "Noted. I'll call Thuli at the front desk to say he's close."),
  ],
  "dm-u-jonah": [
    m("u-jonah", "Today", "11:09", "Do we know if the patch panel at Marula is labelled? Last time it wasn't."),
  ],
  "dm-u-chris": [m("u-chris", "Yesterday", "17:02", "Service key rotated for @DEV-206. Nothing else to change.")],
  "dm-u-thandi": [],
};

/** Presence, from job updates for technicians and app activity for everyone else. */
export function presenceOf(id: string): { label: string; tone: "online" | "busy" | "away" | "off" } {
  const tech = technicians.find((t) => t.id === id);
  if (tech) {
    if (tech.status === "on_site") return { label: "On site", tone: "busy" };
    if (tech.status === "en_route") return { label: "On the way", tone: "busy" };
    if (tech.status === "off") return { label: "Off today", tone: "off" };
    return { label: "Available", tone: "online" };
  }
  if (id === "u-kabelo") return { label: "Away", tone: "away" };
  return { label: "Online", tone: "online" };
}

export type Command = { name: string; usage: string; hint: string };

export const commands: Command[] = [
  { name: "assign", usage: "/assign @SNG-1045 @John", hint: "Give a ticket to someone" },
  { name: "status", usage: "/status @SNG-1036 on site", hint: "Update a ticket's status" },
  { name: "sla", usage: "/sla @SNG-1036", hint: "Show how much SLA time is left" },
  { name: "log", usage: "/log Marula Hotel lift phone dead", hint: "Log a customer's call as a ticket" },
  { name: "remind", usage: "/remind 15m check Marula", hint: "Set yourself a reminder" },
];

/** What people say back when they're mentioned, so the demo feels alive. */
export const replies: Record<string, string[]> = {
  "u-jonah": ["On it.", "Five minutes out.", "Will do, thanks."],
  "u-sipho": ["I can take it.", "Heading there now."],
  "u-mpho": ["Almost done here, then I'm free."],
  "u-ruth": ["Sure, I'm back at base."],
  "u-tom": ["Got it."],
  "u-john": ["I'm off today, back tomorrow."],
  "u-thandi": ["Looking now.", "On it, will update the ticket."],
  "u-chris": ["Will check after this review.", "On it 👍"],
  "u-anika": ["Reviewing now 👀", "Good catch, fixing."],
  "u-kabelo": ["Back in 10."],
  "u-naledi": ["Thanks, noted."],
  "u-lerato": ["Thanks for the heads-up."],
};
