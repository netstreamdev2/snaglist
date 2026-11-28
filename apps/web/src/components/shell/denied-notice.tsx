"use client";

import { useEffect, useState } from "react";
import { IconShield, IconClose } from "@/components/icons";

const AREA_NAMES: Record<string, string> = { administration: "Administration", management: "Management", platform: "Organisations" };

/**
 * When the server turns someone away from an area their role can't open,
 * it sends them here with ?denied=…; this says why, then tidies the URL.
 */
export function DeniedNotice() {
  const [area, setArea] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const denied = url.searchParams.get("denied");
    if (!denied || !AREA_NAMES[denied]) return;
    url.searchParams.delete("denied");
    window.history.replaceState(window.history.state, "", url);
    const frame = requestAnimationFrame(() => setArea(denied));
    const hide = window.setTimeout(() => setArea(null), 7000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(hide);
    };
  }, []);

  if (!area) return null;
  return (
    <div role="status" className="panel-in flex items-center gap-3 border-l-2 border-risk bg-[#fbf0e4] px-4 py-3 text-[13.5px] text-[#8a3f06]">
      <IconShield size={18} className="shrink-0" />
      <span className="flex-1">
        <strong className="font-semibold">{AREA_NAMES[area]}</strong> is only open to {area === "platform" ? "platform super admins" : "admins"}. Ask an admin if you need access.
      </span>
      <button type="button" onClick={() => setArea(null)} aria-label="Dismiss" className="grid size-8 place-items-center hover:bg-[#f6e3cc]">
        <IconClose size={16} />
      </button>
    </div>
  );
}
