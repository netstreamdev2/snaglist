"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps support access live on screen. Listens (Supabase Realtime) for
 * changes to support grants and requests, and re-renders the page from
 * the server when one lands. Realtime only sends rows the signed-in
 * person may read, so an admin hears about their own workspace and a
 * platform admin about every workspace's status, nothing more.
 */
export function LiveRefresh({ orgId }: { orgId?: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => router.refresh(), 200);
    };
    const filter = orgId ? { filter: `org_id=eq.${orgId}` } : {};
    const channel = supabase
      .channel(`support-live:${orgId ?? "platform"}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "support_grants", ...filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "support_requests", ...filter }, refresh)
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [orgId, router]);
  return null;
}

/** Re-renders from the server when a time passes (access running out), so nothing stays open on screen after it has closed. */
export function RefreshAt({ iso }: { iso: string }) {
  const router = useRouter();
  useEffect(() => {
    const ms = new Date(iso).getTime() - Date.now() + 1000;
    if (!(ms > 0) || ms > 2 ** 31 - 1) return;
    const timer = window.setTimeout(() => router.refresh(), ms);
    return () => window.clearTimeout(timer);
  }, [iso, router]);
  return null;
}
