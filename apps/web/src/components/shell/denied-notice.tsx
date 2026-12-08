"use client";

import { useEffect, useState } from "react";
import { IconClose, IconShield, IconSliders } from "@/components/icons";

const AREA_NAMES: Record<string, string> = { administration: "Administration", management: "Management", platform: "Organisations" };
const OFF_NAMES: Record<string, string> = { field: "Field work", dev: "The dev desk", sales: "Sales", operations: "Operations" };

/**
 * When the server turns someone away from an area their role can't open,
 * it sends them here with ?denied=…; this says why, then tidies the URL.
 * Same for an area the workspace has switched off (?off=…).
 */
export function DeniedNotice() {
  const [area, setArea] = useState<string | null>(null);
  const [off, setOff] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const denied = url.searchParams.get("denied");
    const switched = url.searchParams.get("off");
    const isDenied = Boolean(denied && AREA_NAMES[denied]);
    const isOff = Boolean(switched && OFF_NAMES[switched]);
    if (!isDenied && !isOff) return;
    url.searchParams.delete("denied");
    url.searchParams.delete("off");
    window.history.replaceState(window.history.state, "", url);
    const frame = requestAnimationFrame(() => (isDenied ? setArea(denied) : setOff(switched)));
    const hide = window.setTimeout(() => {
      setArea(null);
      setOff(null);
    }, 7000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(hide);
    };
  }, []);

  if (off)
    return (
      <div role="status" className="panel-in flex items-center gap-3 rounded-2xl bg-paper/90 px-4 py-3 text-[13.5px] text-ink-2 shadow-[inset_3px_0_0_var(--color-forest-700),0_0_0_1px_rgb(16_36_31/0.08)]">
        <IconSliders size={18} className="shrink-0 text-forest-700" />
        <span className="flex-1">
          <strong className="font-semibold text-ink">{OFF_NAMES[off]}</strong> is switched off for this workspace. An admin can turn it on in Settings → Features.
        </span>
        <button type="button" onClick={() => setOff(null)} aria-label="Dismiss" className="grid size-8 place-items-center rounded-lg hover:bg-sand-100">
          <IconClose size={16} />
        </button>
      </div>
    );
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
