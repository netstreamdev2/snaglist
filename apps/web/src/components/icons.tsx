/**
 * Snaglist icon set — drawn for us, owned by us.
 *
 * Grammar: 24px grid · 1.6 stroke · square caps · mitred corners ·
 * no rounded rectangles · one soft accent fill (`.ia`, 16% of
 * currentColor) per icon. Curves appear only where the object is
 * genuinely round (a lens, a dial). Routes and branches run
 * orthogonally, like a circuit. The ticket icon echoes the logo's
 * check: a plain sheet with the check breaking out of the open
 * top-right corner. No notches or perforations.
 */
import type { ReactNode, SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number };

function Svg({ size = 20, strokeWidth = 1.6, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="square"
      strokeLinejoin="miter"
      strokeMiterlimit={10}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/* ── Brand & navigation ─────────────────────────────────────── */

export const IconTicket = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M14 5H4v14h16v-8Z" />
    <path d="M13.5 5H4v14h16v-7" />
    <path d="m8.5 11.5 3 3 8.5-8.5" />
  </Svg>
);

/** Tasks: a checklist; the first box is open at the top-right and the check breaks out of it, like the logo. */
export const IconTasks = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 4.5h5v5h-5z" />
    <path d="M8.5 7.5v2h-5v-5h3M3.5 14.5h5v5h-5zM12.5 7h8M12.5 17h8" />
    <path d="m5.3 6.6 1.7 1.7 4.2-4.2" />
  </Svg>
);

export const IconOverview = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 3.5h7.5v10H3.5z" />
    <path d="M3.5 3.5h7.5v10H3.5zM13 3.5h7.5v6H13zM13 11.5h7.5v9H13zM3.5 15.5h7.5v5H3.5z" />
  </Svg>
);

export const IconInbox = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 13.5h4.3l1.4 2.5h5.6l1.4-2.5h4.3V20h-17Z" />
    <path d="m3.5 13.5 3-8.5h11l3 8.5V20h-17Z" />
    <path d="M3.5 13.5h4.3l1.4 2.5h5.6l1.4-2.5h4.3" />
  </Svg>
);

export const IconHeadset = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 12.5h3.8v6H3.5zM16.7 12.5h3.8v6h-3.8z" />
    <path d="M4.5 12.5V12a7.5 7.5 0 0 1 15 0v.5" />
    <path d="M3.5 12.5h3.8v6H3.5zM16.7 12.5h3.8v6h-3.8z" />
    <path d="M18.6 18.5v2.5h-5" />
  </Svg>
);

export const IconHardHat = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M5.5 16.5v-2a6.5 6.5 0 0 1 13 0v2Z" />
    <path d="M3.5 16.5h17v2.5h-17z" />
    <path d="M5.5 16.5v-2a6.5 6.5 0 0 1 13 0v2" />
    <path d="M10 8.3V5.5h4v2.8M12 9v4" />
  </Svg>
);

export const IconTerminal = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3 4.5h18v4H3z" />
    <path d="M3 4.5h18v15H3zM3 8.5h18" />
    <path d="m7 12 2.5 2L7 16M12.5 16h4" />
  </Svg>
);

export const IconBuilding = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M15 10h5v10.5h-5z" />
    <path d="M3.5 20.5h17" />
    <path d="M5.5 20.5V4H15v16.5M15 10h5v10.5" />
    <path d="M8.75 8h3M8.75 11.5h3M8.75 15h3" />
  </Svg>
);

export const IconPin = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M12 21.5 6.2 12.8a6.5 6.5 0 1 1 11.6 0Z" />
    <path d="M12 21.5 6.2 12.8a6.5 6.5 0 1 1 11.6 0Z" />
    <path d="M10 8h4v4h-4z" />
  </Svg>
);

export const IconTeam = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M6 5.5h6v6H6z" />
    <path d="M6 5.5h6v6H6z" />
    <path d="M3.5 20v-2.5a3 3 0 0 1 3-3h5a3 3 0 0 1 3 3V20" />
    <path d="M15.5 6.5H19v4.5h-3.5M17 14.5h.5a3 3 0 0 1 3 3V20" />
  </Svg>
);

export const IconReports = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M10.5 5.5h3V20h-3z" />
    <path d="M3.5 20h17" />
    <path d="M5.5 12h3v8h-3zM10.5 5.5h3V20h-3zM15.5 9.5h3V20h-3z" />
  </Svg>
);

export const IconSliders = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M13 5h4v4h-4zM7 15h4v4H7z" />
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <path d="M13 5h4v4h-4zM7 15h4v4H7z" />
  </Svg>
);

export const IconQr = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4 4h6v6H4z" />
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5z" />
    <path d="M14 20h.01M20 14h.01" strokeWidth={2.4} />
  </Svg>
);

/* ── Actions ───────────────────────────────────────────────── */

export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle className="ia" cx="10.5" cy="10.5" r="6.5" />
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 4.5 4.5" />
  </Svg>
);

export const IconBell = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
    <path d="M10 21h4" />
  </Svg>
);

export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

export const IconMinus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
);

/** Fit everything in view: four corners closing in on a square. */
export const IconFit = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    <path className="ia" d="M9.5 9.5h5v5h-5z" />
    <path d="M9.5 9.5h5v5h-5z" />
  </Svg>
);

/* ── Chat, people, organisation ────────────────────────────── */

/** A sharp speech square with its tail cut at a right angle. */
export const IconChat = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4 4.5h16v11H10l-4 4v-4H4z" />
    <path d="M4 4.5h16v11H10l-4 4v-4H4z" />
    <path d="M8 9h8M8 12h5" />
  </Svg>
);

export const IconCode = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" />
  </Svg>
);

/** Everyone: a row of three people, the middle one forward. */
export const IconPeople = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M9.5 4.5h5v5h-5z" />
    <path d="M9.5 4.5h5v5h-5zM7 20v-3.5a2.5 2.5 0 0 1 2.5-2.5h5a2.5 2.5 0 0 1 2.5 2.5V20" />
    <path d="M2.5 8h3.5v3.5H2.5zM2.5 18v-1.5a2 2 0 0 1 2-2H5M21.5 8H18v3.5h3.5zM21.5 18v-1.5a2 2 0 0 0-2-2H19" />
  </Svg>
);

/** Management & Admins: an ID badge on its clip. */
export const IconBadge = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M5.5 6.5h13v14h-13z" />
    <path d="M5.5 6.5h13v14h-13zM10 3.5h4v3h-4zM10 10h4v4h-4zM8.5 17.5h7" />
  </Svg>
);

export const IconBriefcase = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 7.5h17v12h-17z" />
    <path d="M3.5 7.5h17v12h-17zM9 7.5V4.5h6v3M3.5 12.5h17M11 12.5v2h2v-2" />
  </Svg>
);

export const IconAt = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16 12V8.5h-8v7h8V17h3.5V5H4.5v14H16" />
  </Svg>
);

export const IconSend = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4 4.5 20.5 12 4 19.5l2.5-7.5z" />
    <path d="M4 4.5 20.5 12 4 19.5l2.5-7.5zM6.5 12h6" />
  </Svg>
);

export const IconHash = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 4 8 20M16 4l-1.5 16M4.5 9h16M3.5 15h16" />
  </Svg>
);

/* ── Code ──────────────────────────────────────────────────── */

/** A branch drawn like a circuit: a trunk with one orthogonal split, square nodes. */
export const IconBranch = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 6.5v11M7 9.5h10v3.5" />
    <path className="ia" d="M5.5 3.5h3v3h-3zM5.5 17.5h3v3h-3zM15.5 13h3v3h-3z" />
    <path d="M5.5 3.5h3v3h-3zM5.5 17.5h3v3h-3zM15.5 13h3v3h-3z" />
  </Svg>
);

/** An issue: a square with a solid square at its heart. */
export const IconIssue = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 4.5h15v15h-15z" />
    <path d="M10.25 10.25h3.5v3.5h-3.5z" fill="currentColor" stroke="none" />
  </Svg>
);

/* ── Equipment ─────────────────────────────────────────────── */

export const IconSwitch = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3 8h18v8H3z" />
    <path d="M3 8h18v8H3z" />
    <path d="M6 11h2v2H6zM10 11h2v2h-2zM14 11h2v2h-2z" />
    <path d="M18.5 12h.01" />
  </Svg>
);

/** Radio waves are genuinely round, so they may curve. */
export const IconWifi = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 9.5a12 12 0 0 1 17 0M6.5 12.8a7.5 7.5 0 0 1 11 0M9.5 16a3 3 0 0 1 5 0" strokeLinecap="butt" />
    <path className="ia" d="M11 18.5h2v2h-2z" />
    <path d="M11 18.5h2v2h-2z" />
  </Svg>
);

export const IconServer = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4 4h16v7H4z" />
    <path d="M4 4h16v7H4zM4 13h16v7H4z" />
    <path d="M7.5 7.5h4M7.5 16.5h4M16 7.5h.5M16 16.5h.5" />
  </Svg>
);

export const IconPrinter = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 9h17v8h-17z" />
    <path d="M7 9V4h10v5M7 17H3.5V9h17v8H17" />
    <path d="M7 14h10v6.5H7z" />
  </Svg>
);

export const IconScreen = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3 5h18v11H3z" />
    <path d="M3 5h18v11H3zM8.5 20h7M12 16v4" />
  </Svg>
);

/** A line coming in from the street: two ends joined like a circuit. */
export const IconCable = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 6h5v5h-5z" />
    <path d="M3.5 6h5v5h-5zM15.5 13h5v5h-5z" />
    <path d="M8.5 8.5H12v7h3.5" />
  </Svg>
);

export const IconMenu = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7.5h16M4 12h10M4 16.5h13" />
  </Svg>
);

export const IconClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

export const IconMore = (p: IconProps) => (
  <Svg {...p} stroke="none">
    <path d="M5 11h2.2v2.2H5zM10.9 11h2.2v2.2h-2.2zM16.8 11H19v2.2h-2.2z" fill="currentColor" />
  </Svg>
);

export const IconFilter = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6.5h16M7 12h10M10 17.5h4" />
  </Svg>
);

export const IconChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </Svg>
);

export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
  </Svg>
);

export const IconChevronsUpDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="m8.5 9.5 3.5-3.5 3.5 3.5M8.5 14.5l3.5 3.5 3.5-3.5" />
  </Svg>
);

export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h13.5M13.5 6.5 19 12l-5.5 5.5" />
  </Svg>
);

export const IconArrowUpRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="m7.5 16.5 8.5-8.5M9 7.5h7.5V15" />
  </Svg>
);

export const IconArrowUp = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 19V5.5M6.5 10.5 12 5l5.5 5.5" />
  </Svg>
);

export const IconArrowDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v13.5M6.5 13.5 12 19l5.5-5.5" />
  </Svg>
);

export const IconLogout = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 4.5h5.5v15H14" />
    <path d="m10 16-4-4 4-4M6.5 12H15" />
  </Svg>
);

export const IconTable = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 4.5h17v5h-17z" />
    <path d="M3.5 4.5h17v15h-17zM3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />
  </Svg>
);

export const IconColumns = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M10.5 5.5h3V20h-3z" />
    <path d="M3.5 20h17" />
    <path d="M5.5 20v-8h3v8M10.5 20V5.5h3V20M15.5 20V9.5h3V20" />
  </Svg>
);

export const IconLink = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 9h8v6h-8z" />
    <path d="M10 9H3.5v6H10M14 9h6.5v6H14M8.5 12h7" />
  </Svg>
);

/* ── Work & field ──────────────────────────────────────────── */

export const IconTimer = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M12 13.5V6.5a7 7 0 0 1 6.06 3.5Z" />
    <circle cx="12" cy="13.5" r="7" />
    <path d="M12 13.5V10M10 2.5h4M18.5 6.5l1.2-1.2" />
  </Svg>
);

/** An orthogonal route between two square waypoints. */
export const IconRoute = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 16.5h4v4h-4z" />
    <path d="M3.5 16.5h4v4h-4zM16.5 3.5h4v4h-4z" />
    <path d="M7.5 18.5H15v-7H9v-6h7.5" />
  </Svg>
);

export const IconNavigate = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4.5 11 19.5 4.5 13 19.5l-1.8-6.7Z" />
    <path d="M4.5 11 19.5 4.5 13 19.5l-1.8-6.7Z" />
  </Svg>
);

/** A van for supplier runs (same drawing as the phone's). */
export const IconVan = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M2.5 6.5h11v9.5h-11z" />
    <path d="M2.5 6.5h11v9.5h-11zM13.5 9.5h4.5l3.5 3.5v3h-8M5 16v2.5h3V16M15.5 16v2.5h3V16" />
  </Svg>
);

/** A box for collections, seen at an angle (same drawing as the phone's). */
export const IconBox = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M12 11.5l8-4v9l-8 4z" />
    <path d="M4 7.5l8-4 8 4v9l-8 4-8-4zM4 7.5l8 4 8-4M12 11.5v9" />
  </Svg>
);

export const IconPhone = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4.5 3.5h4.3l1.6 4.2-2.2 1.6a11 11 0 0 0 6.5 6.5l1.6-2.2 4.2 1.6v4.3H18A13.5 13.5 0 0 1 4.5 6Z" />
    <path d="M4.5 3.5h4.3l1.6 4.2-2.2 1.6a11 11 0 0 0 6.5 6.5l1.6-2.2 4.2 1.6v4.3H18A13.5 13.5 0 0 1 4.5 6Z" />
  </Svg>
);

/** Branch merged: square commits, orthogonal lines. */
export const IconMerge = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M16 16.5h4v4h-4z" />
    <path d="M4 3.5h4v4H4zM4 16.5h4v4H4zM16 16.5h4v4h-4z" />
    <path d="M6 7.5v9M18 16.5V7h-7" />
    <path d="M13.5 4.5 11 7l2.5 2.5" />
  </Svg>
);

export const IconCamera = (p: IconProps) => (
  <Svg {...p}>
    <circle className="ia" cx="12" cy="12.8" r="3.6" />
    <path d="M4 7h4l1.5-2h5L16 7h4v12.5H4Z" />
    <circle cx="12" cy="12.8" r="3.6" />
  </Svg>
);

export const IconSignature = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 16.5c1.8-2.6 3.4-8.5 5.4-8.5 2.3 0-.7 8.4 1.5 8.4 1.3 0 2.2-3 3.5-3 1.1 0 .9 2 2.1 2 .8 0 1.6-.5 2.5-1.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3.5 20.5h17" />
  </Svg>
);

export const IconCalendar = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 5h17v5h-17z" />
    <path d="M3.5 5h17v15.5h-17zM3.5 10h17M8 3v4M16 3v4" />
  </Svg>
);

/* ── Status & trust ────────────────────────────────────────── */

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);

export const IconAlert = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M12 3.5 21 19.5H3Z" />
    <path d="M12 3.5 21 19.5H3Z" />
    <path d="M12 9.5v4.5" />
    <path d="M11.1 16.3h1.8v1.6h-1.8z" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconShield = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M12 3.5 19 6v5.5c0 4.3-2.9 7.8-7 9-4.1-1.2-7-4.7-7-9V6Z" />
    <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.8-7 9-4.1-1.2-7-4.7-7-9V6Z" />
    <path d="m9 12 2 2 4-4" />
  </Svg>
);

export const IconMail = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3 5.5h18v13H3z" />
    <path d="M3 5.5h18v13H3z" />
    <path d="m3.5 6.5 8.5 6 8.5-6" />
  </Svg>
);

export const IconLock = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M4.5 10.5h15v10h-15z" />
    <path d="M4.5 10.5h15v10h-15z" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2" />
  </Svg>
);

export const IconEye = (p: IconProps) => (
  <Svg {...p}>
    <circle className="ia" cx="12" cy="12" r="2.8" />
    <path d="M2.8 12S6 5.5 12 5.5 21.2 12 21.2 12 18 18.5 12 18.5 2.8 12 2.8 12Z" />
    <circle cx="12" cy="12" r="2.8" />
  </Svg>
);

export const IconEyeOff = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.2 6.5 9.2 6.5a15 15 0 0 1-2.3 3.2M6.6 7.3C4.2 8.9 2.8 12 2.8 12s3.2 6.5 9.2 6.5c1.6 0 3-.5 4.2-1.1" />
    <path d="M10 10.1a2.8 2.8 0 0 0 3.9 3.9M4 4l16 16" />
  </Svg>
);

export const IconKey = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M3.5 11.5h8v8h-8z" />
    <path d="M3.5 11.5h8v8h-8z" />
    <path d="M11.5 11.5 19.5 3.5M16.5 6.5 19 9M14.3 8.7l1.8 1.8" />
  </Svg>
);

/* ── Ticket status glyphs: square, like a printed tick-box ── */

export const StatusNew = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5h14v14H5z" strokeDasharray="2.6 2.4" strokeLinecap="butt" />
  </Svg>
);

export const StatusProgress = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5h14v14H5z" />
    <path d="M12 8h4v8h-4z" fill="currentColor" stroke="none" />
  </Svg>
);

export const StatusWaiting = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5h14v14H5z" />
    <path d="M10 9.5v5M14 9.5v5" />
  </Svg>
);

/** Three ridges of a fingerprint (the phone's keypad). */
export const IconFingerprint = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M8.5 20.5v-9a3.5 3.5 0 0 1 7 0v9z" />
    <path d="M5 18v-6.5a7 7 0 0 1 14 0V16" />
    <path d="M8.5 20.5v-9a3.5 3.5 0 0 1 7 0V18" />
    <path d="M12 11.5v9" />
  </Svg>
);

/** Delete a digit (the phone's keypad). */
export const IconBackspace = (p: IconProps) => (
  <Svg {...p}>
    <path className="ia" d="M9 5.5h11.5v13H9L3.5 12Z" />
    <path d="M9 5.5h11.5v13H9L3.5 12Z" />
    <path d="m12 9.5 5 5M17 9.5l-5 5" />
  </Svg>
);

/** Handed to someone outside: the square opens at the corner and an arrow leaves through it. */
export const StatusThirdParty = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 5H5v14h14v-8" />
    <path d="M12 12l7.5-7.5M14.5 4.5h5v5" />
  </Svg>
);

export const StatusDone = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.2 4.2h15.6v15.6H4.2z" fill="currentColor" stroke="none" />
    <path d="m8.4 12.2 2.5 2.5 4.7-5" stroke="var(--color-paper)" strokeWidth={1.9} />
  </Svg>
);
