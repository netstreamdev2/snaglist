import { useEffect, useEffectEvent } from "react";

/*
 * Opening a record from the bell, a pop-up card or the search. The link
 * carries what to open (?ticket=SNG-1036, ?client=…, ?site=…), which a page
 * reads when it first opens; if that page is already on screen nothing
 * re-reads it, so it's told directly as well.
 */
const OPEN = "snaglist:open";
export type Openable = "ticket" | "client" | "site";
type Detail = { key: string; value: string };

export const openHere = (key: Openable, value: string) => window.dispatchEvent(new CustomEvent<Detail>(OPEN, { detail: { key, value } }));

export function useOpenHere(key: string, onOpen: (value: string) => void) {
  const open = useEffectEvent(onOpen);
  useEffect(() => {
    const heard = (e: Event) => {
      const d = (e as CustomEvent<Detail>).detail;
      if (d.key === key) open(d.value);
    };
    window.addEventListener(OPEN, heard);
    return () => window.removeEventListener(OPEN, heard);
  }, [key]);
}
