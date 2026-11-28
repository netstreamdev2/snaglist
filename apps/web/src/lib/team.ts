/**
 * Demo team: field technicians and developers. Technician status comes from
 * the job updates they tap on their phones ("On the way", "On site"), never
 * from GPS. Kilometres come from technicians' odometer readings per trip.
 */
import { devItems, type DevItem } from "./dev-board";
import { fieldToday, isClosed, tickets, type FieldStop, type Ticket } from "./mock-data";

export type TechStatus = "on_site" | "en_route" | "available" | "off";

export type Technician = {
  id: string;
  status: TechStatus;
  /** What the status is about, from their last job update */
  statusNote: string;
  area: string;
  phone: string;
  skills: string[];
  since: number;
  month: { km: number; trips: number; sites: number; jobs: number; slaMet: number; rating: number };
  /** Road km per week, last six weeks, oldest first */
  weeklyKm: number[];
};

export type Developer = {
  id: string;
  github: string;
  focus: string[];
  onCall: boolean;
  since: number;
  month: { shipped: number; reviews: number; prsMerged: number };
};

export const technicians: Technician[] = [
  {
    id: "u-jonah",
    status: "en_route",
    statusNote: "On the way to Marula Hotel for SNG-1036",
    area: "Sandton and Randburg",
    phone: "082 555 0131",
    skills: ["PBX and lines", "Cabling", "Access control"],
    since: 2019,
    month: { km: 312, trips: 31, sites: 22, jobs: 29, slaMet: 93, rating: 4.8 },
    weeklyKm: [58, 71, 49, 66, 44, 24],
  },
  {
    id: "u-mpho",
    status: "on_site",
    statusNote: "On site at Fenwick & Co, setting up two workstations",
    area: "Rosebank and the CBD",
    phone: "082 555 0144",
    skills: ["Workstations", "Printers", "Wi-Fi"],
    since: 2022,
    month: { km: 157, trips: 18, sites: 12, jobs: 21, slaMet: 100, rating: 4.9 },
    weeklyKm: [22, 31, 28, 35, 26, 15],
  },
  {
    id: "u-sipho",
    status: "available",
    statusNote: "Free since 09:40 after signing off at Summit College",
    area: "Midrand and Fourways",
    phone: "082 555 0152",
    skills: ["Wi-Fi", "Network switches", "Fibre"],
    since: 2020,
    month: { km: 276, trips: 28, sites: 19, jobs: 26, slaMet: 96, rating: 4.7 },
    weeklyKm: [49, 52, 61, 44, 47, 23],
  },
  {
    id: "u-ruth",
    status: "available",
    statusNote: "Free since 10:30 after Larch Medical Centre",
    area: "Fourways and Bryanston",
    phone: "082 555 0167",
    skills: ["Firewalls and VPN", "Server cabinets", "Cabling"],
    since: 2021,
    month: { km: 198, trips: 22, sites: 15, jobs: 20, slaMet: 95, rating: 5.0 },
    weeklyKm: [31, 38, 35, 42, 33, 19],
  },
  {
    id: "u-tom",
    status: "available",
    statusNote: "Booked for Oakridge Logistics at 13:30",
    area: "East Rand",
    phone: "082 555 0178",
    skills: ["Network switches", "Warehouse scanners", "CCTV"],
    since: 2021,
    month: { km: 241, trips: 24, sites: 17, jobs: 22, slaMet: 91, rating: 4.6 },
    weeklyKm: [44, 39, 47, 41, 45, 25],
  },
  {
    id: "u-john",
    status: "off",
    statusNote: "Off today; back tomorrow for the Fenwick boardroom",
    area: "Rosebank and Sandton",
    phone: "082 555 0189",
    skills: ["Audio-visual", "Cabling", "Screens and mounting"],
    since: 2024,
    month: { km: 132, trips: 15, sites: 11, jobs: 14, slaMet: 93, rating: 4.8 },
    weeklyKm: [21, 26, 30, 24, 31, 0],
  },
];

export const developers: Developer[] = [
  { id: "u-chris", github: "chris-botha", focus: ["API and integrations", "Database"], onCall: true, since: 2022, month: { shipped: 4, reviews: 11, prsMerged: 6 } },
  { id: "u-anika", github: "anika-v", focus: ["Web app", "Mobile app"], onCall: false, since: 2021, month: { shipped: 5, reviews: 9, prsMerged: 7 } },
  { id: "u-kabelo", github: "kabelo-m", focus: ["Mobile app", "Infrastructure"], onCall: false, since: 2025, month: { shipped: 1, reviews: 4, prsMerged: 2 } },
];

export const statusMeta: Record<TechStatus, { label: string; dot: string; text: string }> = {
  on_site: { label: "On site", dot: "bg-forest-600", text: "text-forest-700" },
  en_route: { label: "On the way", dot: "bg-desk-field", text: "text-[#7d5a1f]" },
  available: { label: "Available", dot: "bg-ok", text: "text-ok" },
  off: { label: "Off today", dot: "bg-sand-400", text: "text-ink-3" },
};

export const stopsFor = (techId: string): FieldStop[] => fieldToday.filter((s) => s.tech === techId);
export const signOffsBy = (personId: string): Ticket[] => tickets.filter((t) => t.assignee === personId && isClosed(t.status));
export const openJobsFor = (personId: string): Ticket[] => tickets.filter((t) => t.assignee === personId && !isClosed(t.status));
export const devWork = (devId: string): DevItem[] => devItems.filter((it) => it.assignee === devId && it.stage !== "released");
export const devReviews = (devId: string): DevItem[] => devItems.filter((it) => it.reviewers.includes(devId) && it.stage === "review");
