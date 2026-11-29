import type { ReactNode } from "react";
import {
  IconBadge,
  IconBriefcase,
  IconBuilding,
  IconChat,
  IconCode,
  IconShield,
  IconHardHat,
  IconHeadset,
  IconOverview,
  IconPeople,
  IconPin,
  IconReports,
  IconRoute,
  IconSliders,
  IconTeam,
  IconTerminal,
  IconTicket,
  type IconProps,
} from "@/components/icons";
import { navCounts } from "@/lib/mock-data";
import type { Area, Relevance } from "@/lib/roles";

export type NavItem = {
  href: string;
  label: string;
  icon: (p: IconProps) => ReactNode;
  count?: number;
  blurb: string;
  /** Who may open it beyond Users; checked again on the server by the page itself. */
  access?: Area;
  /** Shown only to people it pertains to (by job title; admins and management see all). */
  pertains?: Relevance;
};

export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Platform",
    items: [{ href: "/platform", label: "Organisations", icon: IconBuilding, access: "platform", blurb: "Every workspace on Snaglist, their people and activity." }],
  },
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: IconOverview, blurb: "Today across every desk." },
      { href: "/tickets", label: "All tickets", icon: IconTicket, count: navCounts.tickets, blurb: "Every open ticket, with filters for desk, client, priority and SLA." },
      { href: "/chat", label: "Chat", icon: IconChat, count: navCounts.chat, blurb: "Channels and direct messages for everyone in the organisation, with @mentions and / commands." },
    ],
  },
  {
    label: "Desks",
    items: [
      { href: "/support", label: "Support", pertains: "support", icon: IconHeadset, blurb: "Customer calls, logged by operations and assigned to the right person. SLAs by contract." },
      { href: "/field", label: "Field jobs", pertains: "field", icon: IconHardHat, count: navCounts.field, blurb: "The dispatch board: jobs on a map and a calendar, routes and kilometres." },
      { href: "/mileage", label: "Trips & mileage", pertains: "drivers", icon: IconRoute, blurb: "Log trips on the map or by hand, fix your own, see who is on the road, and export the month to Excel or PDF." },
      { href: "/dev", label: "Dev board", pertains: "dev", icon: IconTerminal, count: navCounts.dev, blurb: "Bugs linked to GitHub issues and pull requests, through to release." },
    ],
  },
  {
    label: "Records",
    items: [
      { href: "/clients", label: "Clients", icon: IconBuilding, blurb: "Client companies, their contracts, SLA tiers and contacts." },
      { href: "/sites", label: "Sites & assets", icon: IconPin, blurb: "Every site on the map, and every phone line, router and server on it." },
      { href: "/customers", label: "Customers", icon: IconReports, access: "management", blurb: "Recurring revenue, renewals, client health and who keeps us busy." },
      { href: "/pipeline", label: "Pipeline", icon: IconBriefcase, access: "management", blurb: "Deals from first call to signed: lead, qualified, quote, negotiating, won or lost." },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/people", label: "Everyone", icon: IconPeople, blurb: "Everyone in the workspace, with their role and job title." },
      { href: "/people/management", label: "Management & Admins", icon: IconBadge, blurb: "Admins, and everyone whose job title is marked as management." },
      { href: "/technicians", label: "Technicians", icon: IconTeam, blurb: "Field technicians: where they are with their jobs, kilometres and sites this month." },
      { href: "/developers", label: "Developers", icon: IconCode, blurb: "The dev team: what each person is building, reviewing and shipping." },
    ],
  },
  {
    label: "Organisation",
    items: [
      { href: "/management", label: "Management", icon: IconBriefcase, access: "management", blurb: "How the business is doing: SLAs, client health, team load and kilometres." },
      { href: "/administration", label: "Administration", icon: IconShield, access: "administration", blurb: "People, roles and access, invitations and the audit log." },
      { href: "/reports", label: "Reports", icon: IconReports, blurb: "Response times, SLA performance, kilometres per client, exports." },
      { href: "/settings", label: "Settings", icon: IconSliders, blurb: "Workspace, branding, desks, SLAs, security and members." },
    ],
  },
];

export const allNavItems = navGroups.flatMap((g) => g.items);
