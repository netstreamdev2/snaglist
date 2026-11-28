"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Applies the signed-in person's preferences to the page: today, Motion
 * ("Always reduce" sets html[data-motion=reduced], which the CSS and
 * useReducedMotion() both honour). Live, so a change on another device or
 * tab shows at once.
 */
export function PreferencesApplier({ me }: { me: string }) {
  useEffect(() => {
    const sb = createClient();
    const apply = (prefs: { motion?: string } | null | undefined) => {
      if (prefs?.motion === "reduced") document.documentElement.dataset.motion = "reduced";
      else delete document.documentElement.dataset.motion;
    };
    void sb
      .from("user_preferences")
      .select("prefs")
      .eq("user_id", me)
      .maybeSingle()
      .then(({ data }) => apply(data?.prefs as { motion?: string }));
    const ch = sb
      .channel(`prefs:${me}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "user_preferences", filter: `user_id=eq.${me}` }, (p) => apply((p.new as { prefs?: { motion?: string } })?.prefs))
      .subscribe();
    return () => void sb.removeChannel(ch);
  }, [me]);
  return null;
}
