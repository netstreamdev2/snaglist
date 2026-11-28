"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import { TILES, type Place, type Route } from "@/lib/mapbox";
import { prefersReducedMotion } from "@/lib/motion";

const FOREST = "#1A4F43";
const JOBURG: [number, number] = [28.0473, -26.2041];

function pin(label: "A" | "B") {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "display:flex;flex-direction:column;align-items:center;pointer-events:none";
  const box = document.createElement("div");
  box.textContent = label;
  box.style.cssText = `width:28px;height:28px;display:grid;place-items:center;border:2px solid #fff;font:500 12px var(--font-martian),monospace;${label === "A" ? "background:#0d2a23;color:#fff" : "background:#d8c4a0;color:#0d2a23"}`;
  const stem = document.createElement("div");
  stem.style.cssText = `width:2px;height:10px;background:${label === "A" ? "#0d2a23" : "#d8c4a0"}`;
  el.append(box, stem);
  return el;
}

/**
 * The trip map: Mapbox's light tiles in MapLibre, our own square A/B
 * pins, and the road route drawing itself from A to B (shown whole under
 * reduced motion). Click the map to drop B (or A, while choosing a start).
 */
export function RouteMap({ from, to, found, onPick, className }: { from: Place | null; to: Place | null; found: Route | null; onPick: (p: Place) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const markers = useRef<{ A?: MapLibreMarker; B?: MapLibreMarker }>({});
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const pick = useEffectEvent((p: Place) => onPick(p));

  // Create the map once.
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
          style: {
            version: 8,
            sources: { mapbox: { type: "raster", tiles: [TILES], tileSize: 512, maxzoom: 20, attribution: '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' } },
            layers: [{ id: "mapbox", type: "raster", source: "mapbox" }],
          },
          center: JOBURG,
          zoom: 9,
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          maxZoom: 18,
        });
        instance.touchZoomRotate.disableRotation();
        map.current = instance;
        instance.on("load", () => {
          if (!instance) return;
          instance.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          instance.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "square", "line-join": "miter" }, paint: { "line-color": "#ffffff", "line-width": 9 } });
          instance.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "square", "line-join": "miter" }, paint: { "line-color": FOREST, "line-width": 5 } });
          setStatus("ready");
        });
        instance.on("click", (e) => pick({ lat: e.lngLat.lat, lng: e.lngLat.lng, name: null }));
        instance.on("error", () => {
          if (instance && !instance.isStyleLoaded()) setStatus((s) => (s === "loading" ? "failed" : s));
        });
      })
      .catch(() => !cancelled && setStatus("failed"));
    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
      pins.A?.remove();
      pins.B?.remove();
      instance?.remove();
      map.current = null;
    };
  }, []);

  // Pins follow A and B.
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml || status !== "ready") return;
    for (const [key, p] of [
      ["A", from],
      ["B", to],
    ] as const) {
      const current = markers.current[key];
      if (!p) {
        current?.remove();
        markers.current[key] = undefined;
      } else if (current) current.setLngLat([p.lng, p.lat]);
      else markers.current[key] = new ml.Marker({ element: pin(key), anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m);
    }
    if (!found && (from || to)) {
      const only = (to ?? from)!;
      if (from && to) m.fitBounds([[Math.min(from.lng, to.lng), Math.min(from.lat, to.lat)], [Math.max(from.lng, to.lng), Math.max(from.lat, to.lat)]], { padding: 70, duration: prefersReducedMotion() ? 0 : 700, maxZoom: 14 });
      else m.easeTo({ center: [only.lng, only.lat], zoom: Math.max(m.getZoom(), 12), duration: prefersReducedMotion() ? 0 : 700 });
    }
  }, [from, to, found, status]);

  // The route draws itself along the road.
  useEffect(() => {
    const m = map.current;
    if (!m || status !== "ready") return;
    const src = m.getSource("route") as GeoJSONSource | undefined;
    if (!src) return;
    if (!found) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    const lngs = found.line.map((c) => c[0]);
    const lats = found.line.map((c) => c[1]);
    const still = prefersReducedMotion();
    m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 60, duration: still ? 0 : 800 });
    const draw = (n: number) => src.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: found.line.slice(0, Math.max(2, n)) } });
    if (still) {
      draw(found.line.length);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - began) / 1200);
      draw(Math.round(found.line.length * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [found, status]);

  return (
    <div className={className} style={{ position: "relative" }}>
      <div ref={box} className="absolute inset-0" aria-label="Map: click to drop the destination" role="application" />
      {status !== "ready" && (
        <div className="absolute inset-0 grid place-items-center bg-sand-100 px-6 text-center text-[13px] text-ink-3">
          {status === "loading" ? "Loading the map…" : "The map couldn't load here. Search for the places above instead; the road distance still works."}
        </div>
      )}
    </div>
  );
}
