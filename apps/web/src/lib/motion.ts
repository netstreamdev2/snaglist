import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** Reduced by the system, or by Settings → Preferences → Motion ("Always reduce" sets html[data-motion=reduced]). */
const reducedNow = () => window.matchMedia(REDUCED).matches || document.documentElement.dataset.motion === "reduced";

function subscribeReduced(onChange: () => void) {
  const media = window.matchMedia(REDUCED);
  media.addEventListener("change", onChange);
  const watch = new MutationObserver(onChange);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => {
    media.removeEventListener("change", onChange);
    watch.disconnect();
  };
}

/** True when the reader wants less motion (their system setting, or their Snaglist preference). */
export function useReducedMotion() {
  return useSyncExternalStore(subscribeReduced, reducedNow, () => false);
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" && reducedNow();
}

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** False while the tab is in the background, so loops can pause. */
export function usePageVisible() {
  return useSyncExternalStore(subscribeVisibility, () => document.visibilityState === "visible", () => false);
}

/** True while the element is on screen (and rendered: display:none counts as off screen). */
export function useInView(ref: RefObject<Element | null>, threshold = 0.15) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)), { threshold });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, threshold]);
  return inView;
}

/** True while a media query matches (false on the server). */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** sessionStorage flag set by sign-in, read once by the app shell's entrance curtain. */
export const ENTRANCE_KEY = "snaglist:entrance";

export const wait =(ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
