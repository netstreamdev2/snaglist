"use client";

import { useCallback, useEffect, useState } from "react";
import { prefersReducedMotion, useReducedMotion } from "@/lib/motion";

/*
 * Effects for the ticket stage: bursts of our square nodes, rings ringing
 * out, labels flying into the ticket card, magnetic buttons, cards that
 * lean toward the pointer, and text that decodes itself. Plain DOM and Web
 * Animations in one fixed layer above everything (no library). Every one of
 * them does nothing under reduced motion: the result is simply there.
 */

let layer: HTMLDivElement | null = null;

function fxLayer() {
  if (layer && document.body.contains(layer)) return layer;
  layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "80", overflow: "hidden" });
  document.body.appendChild(layer);
  return layer;
}

const still = () => typeof window === "undefined" || prefersReducedMotion();

/** Our square nodes bursting from a point, in a colour (a few paper ones among them). */
export function burst(x: number, y: number, color: string, count = 10) {
  if (still()) return;
  const host = fxLayer();
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    const size = 4 + Math.random() * 5;
    Object.assign(s.style, {
      position: "absolute",
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: "2px",
      background: i % 4 === 0 ? "#fffdf9" : color,
      boxShadow: `0 0 12px ${color}`,
    });
    host.appendChild(s);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.7;
    const dist = 38 + Math.random() * 52;
    s.animate(
      [
        { transform: "translate(0, 0) rotate(0deg) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) rotate(${(Math.random() - 0.5) * 320}deg) scale(0.15)`, opacity: 0 },
      ],
      { duration: 560 + Math.random() * 300, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "forwards" },
    ).onfinish = () => s.remove();
  }
}

/** A burst from the middle of an element. */
export function burstFrom(el: Element | null | undefined, color: string, count?: number) {
  const r = el?.getBoundingClientRect();
  if (r && r.width) burst(r.left + r.width / 2, r.top + r.height / 2, color, count);
}

/** A ring ringing out from an element. */
export function shockwave(el: Element | null | undefined, color: string, scale = 2.6) {
  if (!el || still()) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const size = Math.max(r.width, r.height);
  const ring = document.createElement("span");
  Object.assign(ring.style, {
    position: "absolute",
    left: `${r.left + r.width / 2 - size / 2}px`,
    top: `${r.top + r.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: "999px",
    border: `2px solid ${color}`,
    boxShadow: `0 0 26px ${color}, inset 0 0 18px ${color}`,
  });
  fxLayer().appendChild(ring);
  ring.animate([{ transform: "scale(0.55)", opacity: 0.95 }, { transform: `scale(${scale})`, opacity: 0 }], { duration: 760, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "forwards" }).onfinish = () => ring.remove();
}

const arcs = typeof CSS !== "undefined" && CSS.supports?.("offset-path", "path('M 0 0 L 1 1')");

/**
 * A label lifting off one place and flying in an arc into another, which
 * pulses as it lands. How the ticket card shows where each value came from.
 */
export function flyTo(from: Element | DOMRect | null | undefined, to: Element | null | undefined, label: string, color: string) {
  if (!from || !to || still()) return;
  const a = from instanceof DOMRect ? from : from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!a.width || !b.width || b.bottom < 0 || b.top > window.innerHeight || a.bottom < 0 || a.top > window.innerHeight) return;
  const chip = document.createElement("span");
  chip.textContent = label;
  Object.assign(chip.style, {
    position: "absolute",
    left: "0",
    top: "0",
    padding: "5px 11px",
    borderRadius: "10px",
    font: "600 12.5px/1.2 var(--font-sans, system-ui)",
    color: "#fffdf9",
    background: color,
    boxShadow: `0 12px 30px -8px ${color}, inset 0 1px 0 rgb(255 255 255 / 0.3)`,
    whiteSpace: "nowrap",
    maxWidth: "240px",
    overflow: "hidden",
    textOverflow: "ellipsis",
  });
  fxLayer().appendChild(chip);
  const w = chip.offsetWidth;
  const h = chip.offsetHeight;
  const x0 = a.left + a.width / 2;
  const y0 = a.top + a.height / 2;
  const x1 = b.left + b.width / 2;
  const y1 = b.top + b.height / 2;
  const mx = (x0 + x1) / 2;
  const my = Math.min(y0, y1) - 90;
  const land = () => {
    chip.remove();
    to.animate([{ transform: "scale(1)" }, { transform: "scale(1.08)", filter: "brightness(1.12)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
    burstFrom(to, color, 7);
  };
  const timing: KeyframeAnimationOptions = { duration: 920, easing: "cubic-bezier(0.45, 0, 0.2, 1)", fill: "forwards" };
  if (arcs) {
    Object.assign(chip.style, { offsetPath: `path("M ${x0} ${y0} Q ${mx} ${my} ${x1} ${y1}")`, offsetRotate: "0deg", offsetAnchor: "center" });
    chip.animate(
      [
        { offsetDistance: "0%", transform: "scale(0.6)", opacity: 0 },
        { offsetDistance: "8%", transform: "scale(1.05)", opacity: 1, offset: 0.15 },
        { offsetDistance: "100%", transform: "scale(0.5)", opacity: 0.25 },
      ],
      timing,
    ).onfinish = land;
  } else {
    chip.animate(
      [
        { transform: `translate(${x0 - w / 2}px, ${y0 - h / 2}px) scale(0.6)`, opacity: 0 },
        { transform: `translate(${mx - w / 2}px, ${my - h / 2}px) scale(1.05)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x1 - w / 2}px, ${y1 - h / 2}px) scale(0.5)`, opacity: 0.25 },
      ],
      timing,
    ).onfinish = land;
  }
}

/** Fly a label from an element to the element with `targetId` (the ticket card's slots). */
export const flyToId = (from: Element | DOMRect | null | undefined, targetId: string, label: string, color: string) => {
  if (typeof document === "undefined") return;
  flyTo(from, document.getElementById(targetId), label, color);
};

/**
 * Runs a pointer handler at most once a frame, with the latest event (2026-12-09):
 * a mouse fires far more often than the screen draws, and each run measures the page.
 */
export function perFrame<E extends { clientX: number; clientY: number; pointerType: string }>(run: (e: E) => void) {
  let last: E | null = null;
  let frame = 0;
  return (e: E) => {
    last = e;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (last) run(last);
    });
  };
}

/** A ref for a button that leans a little toward the pointer. */
export function useMagnet(strength = 6) {
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el || still()) return;
      el.classList.add("magnet");
      const move = perFrame((e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const r = el.getBoundingClientRect();
        el.style.translate = `${((e.clientX - r.left) / r.width - 0.5) * strength * 2}px ${((e.clientY - r.top) / r.height - 0.5) * strength * 2}px`;
      });
      const leave = () => {
        el.style.translate = "";
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
      return () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerleave", leave);
      };
    },
    [strength],
  );
}

/** A ref for a card that leans toward the pointer (--rx, --ry) and tells its sheen where the light is (--px, --py, 0–100). */
export function useLean(max = 8) {
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el || still()) return;
      const move = perFrame((e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--rx", `${((0.5 - y) * max).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${((x - 0.5) * max * 1.3).toFixed(2)}deg`);
        el.style.setProperty("--px", (x * 100).toFixed(1));
        el.style.setProperty("--py", (y * 100).toFixed(1));
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
      const leave = () => {
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
      return () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerleave", leave);
      };
    },
    [max],
  );
}

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&+=?";

/**
 * Text that decodes itself: when it changes (and `run`), its letters cycle
 * through glyphs and settle left to right over `ms`. Spaces stay put, so
 * the line keeps its shape. Reduced motion shows it at once.
 */
export function useDecode(text: string, run: boolean, ms = 720) {
  const reduced = useReducedMotion();
  const [anim, setAnim] = useState({ text, k: 1 });
  if (anim.text !== text) setAnim({ text, k: run && !reduced ? 0 : 1 });
  const active = anim.k < 1;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setAnim((a) => ({ ...a, k }));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, anim.text, ms]);
  if (!active) return text;
  const fixed = Math.floor(text.length * anim.k);
  const frame = Math.floor(anim.k * 30);
  return (
    text.slice(0, fixed) +
    text
      .slice(fixed)
      .split("")
      .map((ch, i) => (/\s/.test(ch) ? ch : GLYPHS[(i * 7 + frame * 13 + fixed) % GLYPHS.length]))
      .join("")
  );
}
