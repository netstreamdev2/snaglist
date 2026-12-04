import { useEffect, useEffectEvent } from "react";

/*
 * Opening a ticket from the bell or a pop-up card. The link carries
 * ?ticket=SNG-1036, which All tickets reads when it first opens; if it's
 * already on screen nothing re-reads it, so it's told directly as well.
 */
const OPEN = "snaglist:open-ticket";

export const openTicketHere = (code: string) => window.dispatchEvent(new CustomEvent(OPEN, { detail: code }));

export function useOpenTicket(onOpen: (code: string) => void) {
  const open = useEffectEvent(onOpen);
  useEffect(() => {
    const heard = (e: Event) => open((e as CustomEvent<string>).detail);
    window.addEventListener(OPEN, heard);
    return () => window.removeEventListener(OPEN, heard);
  }, []);
}
