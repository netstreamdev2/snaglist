/**
 * Arriving at All tickets closes the stage (after a ticket is logged it goes
 * to /tickets?ticket=…). A slot keeps its last page on client-side
 * navigation unless the new URL matches something here. Deliberately not a
 * catch-all: that would also claim /login, /platform and /t/… (other route
 * groups) and break them under strict route matching.
 */
export default function CloseStage() {
  return null;
}
