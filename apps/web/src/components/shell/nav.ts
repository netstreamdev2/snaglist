import type { ReactNode } from "react";
import {
  IconBox,
  IconBuilding,
  IconCalendar,
  IconChat,
  IconShield,
  IconHardHat,
  IconHeadset,
  IconOverview,
  IconPeople,
  IconReports,
  IconSliders,
  IconTerminal,
  IconTasks,
  IconTicket,
  type IconProps,
} from "@/components/icons";
import { canOpen, pertains, type Area, type Relevance } from "@/lib/roles";
import type { ModuleKey } from "@/lib/modules";
import type { Viewer } from "@/lib/viewer";

export type NavItem = {
  href: string;
  label: string;
  icon: (p: IconProps) => ReactNode;
  blurb: string;
  /** Who may open it beyond Users; checked again on the server by the page itself. */
  access?: Area;
  /** Shown only to people it pertains to (by job title; admins and management see all). */
  pertains?: Relevance;
  /** Hidden while the workspace has this area switched off (Settings → Features). */
  module?: ModuleKey;
  /** Its tabs (pages that belong together, 2026-12-08): the entry stays lit on each. */
  tabs?: NavTab[];
};

export type NavTab = { href: string; label: string; access?: Area; pertains?: Relevance; module?: ModuleKey };

/*
 * The sidebar (simpler since 2026-12-08: 13 entries instead of 20). Pages
 * that belong together are one entry with tabs across the top of the page
 * (SectionTabs): People (Everyone, Management & Admins, Technicians,
 * Developers), Clients (+ Sites & assets), Field jobs (+ Trips & mileage),
 * Operations (Deliveries, Stock, Suppliers, Pipeline, Revenue & renewals),
 * Reports (+ Management). Their old addresses still work.
 */
export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Platform",
    items: [{ href: "/platform", label: "Organisations", icon: IconBuilding, access: "platform", blurb: "Every workspace on Snaglist, their people and activity." }],
  },
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: IconOverview, blurb: "Today across every desk." },
      {
        href: "/diary",
        label: "Diary",
        icon: IconCalendar,
        blurb: "Meetings, calls and deadlines, with reminders on the phone. Admins keep diaries for others and a private notepad.",
        tabs: [
          { href: "/diary", label: "Diary" },
          { href: "/notes", label: "Notes", access: "pa" },
        ],
      },
      { href: "/tasks", label: "Tasks", icon: IconTasks, blurb: "What to do next: worked out from your tickets, SLAs and follow-ups, plus your own tasks and ones an admin gave you." },
      { href: "/tickets", label: "All tickets", icon: IconTicket, blurb: "Every open ticket, with filters for desk, client, priority and SLA." },
      { href: "/chat", label: "Chat", icon: IconChat, blurb: "Channels and direct messages for everyone in the organisation, with @mentions and / commands." },
    ],
  },
  {
    label: "Desks",
    items: [
      { href: "/support", label: "Support", pertains: "support", icon: IconHeadset, blurb: "Customer calls, logged by operations and assigned to the right person. SLAs by contract." },
      {
        href: "/field",
        label: "Field jobs",
        pertains: "field",
        module: "field",
        icon: IconHardHat,
        blurb: "The dispatch board, technicians on the road, trips and kilometres.",
        tabs: [
          { href: "/field", label: "Field jobs" },
          { href: "/mileage", label: "Trips & mileage", pertains: "drivers" },
        ],
      },
      { href: "/dev", label: "Dev board", pertains: "dev", module: "dev", icon: IconTerminal, blurb: "Bugs linked to GitHub issues and pull requests, through to release." },
    ],
  },
  {
    label: "Records",
    items: [
      {
        href: "/clients",
        label: "Clients",
        icon: IconBuilding,
        blurb: "Client companies, their sites and equipment, contracts and contacts.",
        tabs: [
          { href: "/clients", label: "Clients" },
          { href: "/sites", label: "Sites & assets" },
        ],
      },
      {
        // Operations (2026-12-08): Operations and Admins. Deliveries, stock
        // and suppliers (switch "operations"), and Sales moved in here
        // (switch "sales"). Opens on the first tab the workspace has on.
        href: "/deliveries",
        label: "Operations",
        icon: IconBox,
        access: "operations",
        blurb: "Deliveries, stock and suppliers, and sales: the pipeline, revenue and renewals.",
        tabs: [
          { href: "/deliveries", label: "Deliveries", module: "operations" },
          { href: "/stock", label: "Stock", module: "operations" },
          { href: "/suppliers", label: "Suppliers", module: "operations" },
          { href: "/pipeline", label: "Pipeline", module: "sales" },
          { href: "/customers", label: "Revenue & renewals", module: "sales" },
        ],
      },
    ],
  },
  {
    label: "Organisation",
    items: [
      {
        href: "/people",
        label: "People",
        icon: IconPeople,
        blurb: "Everyone in the workspace, with their role and job title.",
        tabs: [
          { href: "/people", label: "Everyone" },
          { href: "/people/management", label: "Management & Admins" },
          { href: "/technicians", label: "Technicians", module: "field" },
          { href: "/developers", label: "Developers", module: "dev" },
        ],
      },
      {
        href: "/reports",
        label: "Reports",
        icon: IconReports,
        blurb: "The month in figures, and how the business is doing.",
        tabs: [
          { href: "/reports", label: "Monthly report" },
          { href: "/management", label: "Management", access: "management" },
        ],
      },
      { href: "/administration", label: "Administration", icon: IconShield, access: "administration", blurb: "People, roles and access, invitations and the audit log." },
      { href: "/settings", label: "Settings", icon: IconSliders, blurb: "Workspace, features, SLAs, security and members." },
    ],
  },
];

export const allNavItems = navGroups.flatMap((g) => g.items);

type Who = Viewer;

/** Whether someone sees an entry or tab: their access, their job, the workspace's switches. Pages check again on the server. An entry with tabs needs at least one of them. */
export function shows(item: { href: string; access?: Area; pertains?: Relevance; module?: ModuleKey; tabs?: NavTab[] }, viewer: Who): boolean {
  if (item.tabs && !item.tabs.some((t) => shows(t, viewer))) return false;
  if (item.access && !canOpen(item.access, viewer)) return false;
  if (item.pertains && !pertains(item.pertains, viewer)) return false;
  if (item.module && !viewer.modules[item.module]) return false;
  // Support sees chat only if the grant includes it.
  if (item.href === "/chat" && viewer.support && !viewer.support.includeChat) return false;
  return true;
}

/** Where an entry's link goes: its first tab this person can see. */
export function hrefFor(item: NavItem, viewer: Who) {
  return item.tabs?.find((t) => shows(t, viewer))?.href ?? item.href;
}

/** The entry a path belongs to (its own page or one of its tabs). */
export function entryFor(pathname: string) {
  return allNavItems.find((i) => i.href === pathname || i.tabs?.some((t) => t.href === pathname));
}
