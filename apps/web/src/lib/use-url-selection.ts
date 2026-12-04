import { useEffect, useEffectEvent, useRef } from "react";
import { useOpenHere } from "./open-here";

/**
 * Ties one selection to a query parameter (e.g. ?site=s-marula):
 * reads it once after mount so links can open a page on the right thing,
 * then keeps the URL in step so a selection can be shared or refreshed.
 *
 * - The incoming value is read once and remembered, so React Strict Mode's
 *   second effect run (development) can't lose it.
 * - The URL isn't written until that value has been applied, and a page's
 *   default selection is never written on its own: only real changes are.
 */
export function useUrlSelection(key: string, value: string | null, onArrive: (value: string) => void) {
  const arrive = useEffectEvent(onArrive);
  // A search result clicked while this page is already open.
  useOpenHere(key, onArrive);
  const incoming = useRef<string | null | undefined>(undefined);
  const settled = useRef(false);
  const initialValue = useRef(value);

  useEffect(() => {
    if (incoming.current === undefined) incoming.current = new URLSearchParams(window.location.search).get(key);
    const target = incoming.current;
    if (!target) {
      settled.current = true;
      return;
    }
    const frame = requestAnimationFrame(() => {
      arrive(target);
      settled.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);

  useEffect(() => {
    if (!settled.current) return;
    if (value === initialValue.current && !incoming.current) return;
    initialValue.current = "\u0000"; // from here on, every change is written
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url);
  }, [key, value]);
}
