import { useEffect, useState } from "react";
import { DEFAULT_MODULES, modulesFrom, type Modules } from "./modules";
import { supabase, topic } from "./supabase";

/*
 * The workspace's feature switches on the phone (2026-12-08), live: an
 * admin switching Field work, the dev desk or Sales off on the console
 * hides them here too (Trips, the desks on New ticket, Pipeline). Hiding
 * only; row-level security still decides what anyone reads.
 */

let cached: { orgId: string; modules: Modules } | null = null;

export function useModules(orgId: string | undefined): Modules {
  const [state, setState] = useState<{ orgId: string; modules: Modules } | null>(cached);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    const read = () =>
      supabase
        .from("workspace_settings")
        .select("settings")
        .eq("org_id", orgId)
        .maybeSingle()
        .then(({ data }) => {
          if (!alive) return;
          cached = { orgId, modules: modulesFrom(data?.settings) };
          setState(cached);
        });
    void read();
    const ch = supabase
      .channel(topic(`modules:${orgId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "workspace_settings", filter: `org_id=eq.${orgId}` }, () => void read())
      .subscribe();
    return () => {
      alive = false;
      void supabase.removeChannel(ch);
    };
  }, [orgId]);

  return state && state.orgId === orgId ? state.modules : DEFAULT_MODULES;
}
