import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "./motion";

/**
 * FLIP for lists: after the list changes, each row that stayed slides from
 * where it was to where it is now, and new rows rise in, staggered.
 * Pass a signature that changes when the order or membership changes,
 * and attach the returned ref maker to each row. Off for reduced motion.
 */
export function useFlip(signature: string) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const last = useRef(new Map<string, DOMRect>());

  useLayoutEffect(() => {
    const reduced = prefersReducedMotion();
    const next = new Map<string, DOMRect>();
    let entering = 0;
    nodes.current.forEach((el, key) => {
      const rect = el.getBoundingClientRect();
      next.set(key, rect);
      if (reduced) return;
      const before = last.current.get(key);
      if (before) {
        // Works across containers too (e.g. a card moving to another board column).
        const dx = before.left - rect.left;
        const dy = before.top - rect.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
      } else {
        el.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], {
          duration: 460,
          delay: Math.min(entering++, 12) * 40,
          easing: "cubic-bezier(0.22, 0.8, 0.24, 1)",
          fill: "backwards",
        });
      }
    });
    last.current = next;
  }, [signature]);

  return (key: string) => (el: HTMLElement | null) => {
    if (el) nodes.current.set(key, el);
    else nodes.current.delete(key);
  };
}
