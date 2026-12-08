"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import { cn } from "@/lib/cn";
import { prefersReducedMotion } from "@/lib/motion";
import { base, type Health } from "@/lib/places";
import { IconFit, IconMinus, IconPlus } from "@/components/icons";

/* ─────────────────────────────────────────────────────────────
   A real map (MapLibre + OpenFreeMap tiles, no API key), recoloured
   into the Snaglist palette, with our own sharp pins: where each
   client is, nothing else. Selecting a site frames it. (Kilometres
   come from technicians' odometer readings, never from the map.)
   If the map can't load (offline, no WebGL) a schematic takes over
   with the same pins, so the page never shows an empty box.
   ───────────────────────────────────────────────────────────── */

export type MapPoint = { id: string; lat: number; lng: number; title: string; subtitle?: string; health: Health; open: number };

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

type Lib = typeof import("maplibre-gl");
type LngLat = [number, number];

function boundsOf(points: { lat: number; lng: number }[]): [LngLat, LngLat] {
  const all = points.length ? points : [base];
  const lngs = all.map((p) => p.lng);
  const lats = all.map((p) => p.lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/** Recolour the open style into sand, paper and forest. Every call is guarded: styles change. */
function brand(map: MapLibreMap) {
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id;
    const set = (prop: Parameters<MapLibreMap["setPaintProperty"]>[1], value: string) => {
      try {
        map.setPaintProperty(id, prop, value);
      } catch {
        // Not every layer has every property.
      }
    };
    if (layer.type === "background") set("background-color", "#f6f1e7");
    else if (layer.type === "fill") {
      if (id === "water") set("fill-color", "#d3e0da");
      else if (id === "park" || id.startsWith("landcover")) set("fill-color", "#e4eadb");
      else if (id === "landuse_residential") set("fill-color", "#f1ebdf");
      else if (id === "building") set("fill-color", "#ebe2d2");
      else set("fill-color", "#efe8da");
    } else if (layer.type === "line") {
      if (id.startsWith("waterway")) set("line-color", "#c5d6cd");
      else if (id.includes("casing")) set("line-color", "#e3d9c6");
      else if (id.includes("motorway") || id.includes("major")) set("line-color", "#fffdf9");
      else if (id.startsWith("highway")) set("line-color", "#fbf7ef");
      else if (id.startsWith("railway")) set("line-color", "#d8cdb9");
      else if (id.startsWith("boundary")) set("line-color", "#c9b996");
    } else if (layer.type === "symbol") {
      set("text-color", id.startsWith("label_city") || id.startsWith("label_town") ? "#3f4f49" : "#7a8781");
      set("text-halo-color", "#fcfaf5");
    }
  }
}

function buildPin(kind: "site" | "base") {
  const pin = document.createElement("button");
  pin.type = "button";
  pin.className = "map-pin";
  for (const part of ["ring", "head", "stem", "shadow", "label"]) {
    const el = document.createElement("span");
    el.className = `map-pin__${part}`;
    pin.appendChild(el);
  }
  if (kind === "base") {
    pin.dataset.health = "base";
    pin.querySelector(".map-pin__head")!.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  }
  return pin;
}

function setLabel(pin: HTMLElement, title: string, subtitle?: string) {
  const label = pin.querySelector(".map-pin__label")!;
  label.textContent = title;
  if (subtitle) {
    const small = document.createElement("small");
    small.textContent = subtitle;
    label.appendChild(small);
  }
}

/** Fallback: the same pins on a plain grid, placed by latitude and longitude. */
function Schematic({ points, selectedId, focusIds, onSelect }: { points: MapPoint[]; selectedId?: string | null; focusIds?: string[]; onSelect?: (id: string | null) => void }) {
  const [[minLng, minLat], [maxLng, maxLat]] = boundsOf(points);
  const place = (lat: number, lng: number) => ({
    left: `${8 + ((lng - minLng) / (maxLng - minLng || 1)) * 84}%`,
    top: `${14 + ((maxLat - lat) / (maxLat - minLat || 1)) * 76}%`,
  });
  return (
    <div className="absolute inset-0 bg-[#f6f1e7] bg-[linear-gradient(var(--color-sand-300)_1px,transparent_1px),linear-gradient(90deg,var(--color-sand-300)_1px,transparent_1px)] bg-[size:48px_48px]">
      <p className="print-label absolute top-3 left-3 bg-paper/90 px-2 py-1 text-ink-3">Schematic · map tiles unavailable</p>
      {points.map((p, i) => (
        <div key={p.id} className="absolute -translate-x-1/2 -translate-y-full" style={{ ...place(p.lat, p.lng), zIndex: p.id === selectedId ? 5 : undefined }}>
          <button
            type="button"
            className="map-pin"
            data-health={p.health}
            data-open={p.open > 0}
            data-selected={p.id === selectedId}
            data-dim={Boolean(focusIds && !focusIds.includes(p.id))}
            style={{ "--i": i } as React.CSSProperties}
            onClick={() => onSelect?.(p.id)}
            aria-label={`${p.title}${p.subtitle ? `, ${p.subtitle}` : ""}`}
          >
            <span className="map-pin__ring" />
            <span className="map-pin__head">{p.open || ""}</span>
            <span className="map-pin__stem" />
            <span className="map-pin__shadow" />
            <span className="map-pin__label">
              {p.title}
              {p.subtitle && <small>{p.subtitle}</small>}
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}

export function SiteMap({
  points,
  selectedId,
  onSelect,
  focusIds,
  padding = { top: 72, right: 72, bottom: 72, left: 72 },
  className,
  label = "Map of sites",
  onPick,
}: {
  points: MapPoint[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Sites to frame and keep bright; the rest are dimmed. */
  focusIds?: string[];
  /** Room to keep clear when framing, e.g. under an overlaid panel. */
  padding?: { top: number; right: number; bottom: number; left: number };
  className?: string;
  label?: string;
  /** When set, clicking the map drops (or moves) a pin there. */
  onPick?: (at: { lat: number; lng: number }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const lib = useRef<Lib | null>(null);
  const markers = useRef(new Map<string, { marker: MapLibreMarker; pin: HTMLElement }>());
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  const select = useEffectEvent((id: string | null) => onSelect?.(id));
  const pick = useEffectEvent((at: { lat: number; lng: number }) => (onPick ? (onPick(at), true) : false));
  const firstBounds = useEffectEvent(() => boundsOf(focusIds?.length ? points.filter((p) => focusIds.includes(p.id)) : points));
  const framePadding = useEffectEvent(() => padding);

  // 1. Create the map once, loading MapLibre only on pages that need it.
  useEffect(() => {
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    const pins = markers.current;
    const giveUp = window.setTimeout(() => !cancelled && setStatus((s) => (s === "loading" ? "failed" : s)), 12000);

    import("maplibre-gl")
      .then((ml) => {
        if (cancelled || !box.current) return;
        lib.current = ml;
        ml.setWorkerUrl(new URL(`/vendor/maplibre-gl-worker-${ml.getVersion()}.mjs`, window.location.origin).href);
        instance = new ml.Map({
          container: box.current,
          style: STYLE_URL,
          bounds: firstBounds(),
          fitBoundsOptions: { padding: framePadding() },
          attributionControl: { compact: true },
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          maxZoom: 17,
        });
        instance.touchZoomRotate.disableRotation();
        map.current = instance;

        instance.on("load", () => {
          if (!instance) return;
          brand(instance);

          setStatus("ready");
        });
        instance.on("click", (e) => {
          if (!pick({ lat: e.lngLat.lat, lng: e.lngLat.lng })) select(null);
        });
        instance.on("error", () => {
          if (instance && !instance.isStyleLoaded()) setStatus((s) => (s === "loading" ? "failed" : s));
        });
      })
      .catch(() => !cancelled && setStatus("failed"));

    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
      instance?.remove();
      map.current = null;
      pins.clear();
    };
  }, []);

  // 2. Keep the pins in step with the points.
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (status !== "ready" || !m || !ml) return;
    const existing = markers.current;

    for (const [id, { marker }] of existing) {
      if (!points.some((p) => p.id === id)) {
        marker.remove();
        existing.delete(id);
      }
    }

    points.forEach((p, i) => {
      let entry = existing.get(p.id);
      if (!entry) {
        const pin = buildPin("site");
        pin.style.setProperty("--i", String(i));
        pin.addEventListener("click", (e) => {
          e.stopPropagation();
          select(p.id);
        });
        const holder = document.createElement("div");
        holder.appendChild(pin);
        entry = { marker: new ml.Marker({ element: holder, anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m), pin };
        existing.set(p.id, entry);
      }
      const { pin } = entry;
      pin.dataset.health = p.health;
      pin.dataset.open = String(p.open > 0);
      pin.querySelector(".map-pin__head")!.textContent = p.open ? String(p.open) : "";
      setLabel(pin, p.title, p.subtitle);
      pin.setAttribute("aria-label", `${p.title}${p.subtitle ? `, ${p.subtitle}` : ""}${p.open ? `, ${p.open} open ${p.open === 1 ? "ticket" : "tickets"}` : ""}`);
    });
  }, [status, points]);

  // 3. Selection and dimming.
  useEffect(() => {
    markers.current.forEach(({ pin, marker }, id) => {
      const selected = id === selectedId;
      pin.dataset.selected = String(selected);
      pin.dataset.dim = String(Boolean(focusIds && !focusIds.includes(id)));
      marker.getElement().style.zIndex = selected ? "5" : "";
    });
  }, [selectedId, focusIds, status, points]);

  // 4. Camera: frame the selected site; otherwise frame whatever is in focus.
  //    (No route line: kilometres come from technicians' odometer readings, not the map.)
  const focusKey = focusIds?.join("|") ?? "";
  useEffect(() => {
    const m = map.current;
    if (status !== "ready" || !m) return;
    const reduced = prefersReducedMotion();
    const target = points.find((p) => p.id === selectedId);
    if (!target) {
      const inFocus = focusKey ? points.filter((p) => focusKey.split("|").includes(p.id)) : points;
      m.fitBounds(boundsOf(inFocus.length ? inFocus : points), { padding: framePadding(), duration: reduced ? 0 : 1100, maxZoom: 14 });
      return;
    }
    m.fitBounds(boundsOf([target]), { padding: framePadding(), duration: reduced ? 0 : 1300, maxZoom: 14 });
  }, [selectedId, focusKey, status, points]);

  const zoom = (dir: 1 | -1) => (dir === 1 ? map.current?.zoomIn() : map.current?.zoomOut());
  const fitAll = () => {
    onSelect?.(null);
    map.current?.fitBounds(boundsOf(points), { padding, duration: prefersReducedMotion() ? 0 : 1100 });
  };

  return (
    <div className={cn("snag-map relative isolate overflow-hidden bg-[#f6f1e7]", className)} role="region" aria-label={label}>
      <div ref={box} className={cn("absolute inset-0 transition-opacity duration-700", status === "ready" ? "opacity-100" : "opacity-0", onPick && "[&_canvas]:cursor-crosshair")} />

      {status === "loading" && (
        <div aria-hidden="true" className="absolute inset-0 grid place-items-center bg-[linear-gradient(var(--color-sand-300)_1px,transparent_1px),linear-gradient(90deg,var(--color-sand-300)_1px,transparent_1px)] bg-[size:48px_48px]">
          <span className="print-label blink bg-paper px-2.5 py-1.5 text-ink-3">Loading map</span>
        </div>
      )}
      {status === "failed" && <Schematic points={points} selectedId={selectedId} focusIds={focusIds} onSelect={onSelect} />}

      {/* Our own controls: sharp, joined, top-right */}
      {status === "ready" && (
        <div className="map-controls pop-in absolute right-3 bottom-8 z-10 flex flex-col border border-sand-300 bg-paper shadow-[0_8px_18px_rgb(16_36_31/0.1)]">
          <button type="button" onClick={() => zoom(1)} aria-label="Zoom in" className="grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
            <IconPlus size={17} />
          </button>
          <button type="button" onClick={() => zoom(-1)} aria-label="Zoom out" className="grid size-9 place-items-center border-y border-sand-300 text-ink-2 transition hover:bg-sand-100 hover:text-ink">
            <IconMinus size={17} />
          </button>
          <button type="button" onClick={fitAll} aria-label="Show every site" className="grid size-9 place-items-center text-ink-2 transition hover:bg-sand-100 hover:text-ink">
            <IconFit size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
