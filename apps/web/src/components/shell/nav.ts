import type { ReactNode } from "react";
import {
  IconBuilding,
  IconHardHat,
  IconHeadset,
  IconInbox,
  IconOverview,
  IconPin,
  IconReports,
  IconSliders,
  IconTeam,
  IconTerminal,
  IconTicket,
  type IconProps,
} from "@/components/icons";
import { navCounts } from "@/lib/mock-data";

export type NavItem = {
  href: string;
  label: string;
  icon: (p: IconProps) => ReactNode;
  count?: number;
  blurb: string;
};

export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: IconOverview, blurb: "Today across every desk." },
      { href: "/inbox", label: "Inbox", icon: IconInbox, count: navCounts.inbox, blurb: "New reports from email, the portal and QR stickers, waiting to be sorted." },
      { href: "/tickets", label: "All tickets", icon: IconTicket, count: navCounts.tickets, blurb: "Every open ticket, with filters for desk, client, priority and SLA." },
    ],
  },
  {
    label: "Desks",
    items: [
      { href: "/support", label: "Support", icon: IconHeadset, blurb: "Customer reports, SLAs by contract, and replies from one shared address." },
      { href: "/field", label: "Field jobs", icon: IconHardHat, count: navCounts.field, blurb: "The dispatch board: jobs on a map and a calendar, routes and kilometres." },
      { href: "/dev", label: "Dev board", icon: IconTerminal, count: navCounts.dev, blurb: "Bugs linked to GitHub issues and pull requests, through to release." },
    ],
  },
  {
    label: "Records",
    items: [
      { href: "/clients", label: "Clients", icon: IconBuilding, blurb: "Client companies, their contracts, SLA tiers and contacts." },
      { href: "/sites", label: "Sites & assets", icon: IconPin, blurb: "Every site on the map, and every phone line, router and server on it." },
      { href: "/technicians", label: "Technicians", icon: IconTeam, blurb: "Your team, their jobs, kilometres and sites visited this month." },
    ],
  },
  {
    label: "Insight",
    items: [
      { href: "/reports", label: "Reports", icon: IconReports, blurb: "Response times, SLA performance, kilometres per client, exports." },
      { href: "/settings", label: "Settings", icon: IconSliders, blurb: "Workspace, branding, desks, SLAs, security and members." },
    ],
  },
];

export const allNavItems = navGroups.flatMap((g) => g.items);
