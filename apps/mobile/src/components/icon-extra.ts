// Phone-only icons, drawn to the same grammar as the web set (24px grid, 1.6 stroke, square caps,
// one soft accent fill). Kept apart from icon-data.ts, which is regenerated from the web.
export const EXTRA_ICONS = {
  // Tasks, copied from the web's IconTasks: a checklist whose first box is open at the top-right, the check breaking out.
  Tasks: [
    { tag: "path", accent: true, d: "M3.5 4.5h5v5h-5z" },
    { tag: "path", accent: false, d: "M8.5 7.5v2h-5v-5h3M3.5 14.5h5v5h-5zM12.5 7h8M12.5 17h8" },
    { tag: "path", accent: false, d: "m5.3 6.6 1.7 1.7 4.2-4.2" },
  ],
  // A signature over a line, copied from the web's IconSignature (client sign-off).
  Signature: [{ tag: "path", accent: false, d: "M3.5 16.5c1.8-2.6 3.4-8.5 5.4-8.5 2.3 0-.7 8.4 1.5 8.4 1.3 0 2.2-3 3.5-3 1.1 0 .9 2 2.1 2 .8 0 1.6-.5 2.5-1.2M3.5 20.5h17" }],
  // Two sharp links joined, copied from the web's IconLink (customer links).
  Link: [
    { tag: "path", accent: true, d: "M3.5 9h8v6h-8z" },
    { tag: "path", accent: false, d: "M10 9H3.5v6H10M14 9h6.5v6H14M8.5 12h7" },
  ],
  // A microphone: a sharp capsule on a stand (the stand curves because a mic stand does).
  Mic: [
    { tag: "path", accent: true, d: "M9 3.5h6v9.5H9z" },
    { tag: "path", accent: false, d: "M9 3.5h6v9.5H9zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 20.5h7" },
  ],
  // Play and pause for voice notes.
  Play: [
    { tag: "path", accent: true, d: "M7 4.5v15l12-7.5z" },
    { tag: "path", accent: false, d: "M7 4.5v15l12-7.5z" },
  ],
  Pause: [{ tag: "path", accent: false, d: "M7.5 5v14M16.5 5v14" }],
  // A van for supplier runs: a sharp body, a cab, square wheels' arches.
  Van: [
    { tag: "path", accent: true, d: "M2.5 6.5h11v9.5h-11z" },
    { tag: "path", accent: false, d: "M2.5 6.5h11v9.5h-11zM13.5 9.5h4.5l3.5 3.5v3h-8M5 16v2.5h3V16M15.5 16v2.5h3V16" },
  ],
  // A box for collections, seen at an angle.
  Box: [
    { tag: "path", accent: true, d: "M12 11.5l8-4v9l-8 4z" },
    { tag: "path", accent: false, d: "M4 7.5l8-4 8 4v9l-8 4-8-4zM4 7.5l8 4 8-4M12 11.5v9" },
  ],
  Stop: [
    { tag: "path", accent: true, d: "M6 6h12v12H6z" },
    { tag: "path", accent: false, d: "M6 6h12v12H6z" },
  ],
} as const;
