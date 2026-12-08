import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { supabase, topic } from "./supabase";

/*
 * How many chat messages are waiting for you across every conversation you
 * can read (2026-12-08): the count on the Chat button in Today's top bar,
 * since Chat moved out of the tab bar. chat_unread() decides (RLS: your
 * channels and your own DMs only). Refreshed when a message arrives and
 * whenever the screen comes back into view (after reading a conversation).
 */
export function useChatUnread(orgId: string | undefined) {
  const [count, setCount] = useState(0);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    void supabase.rpc("chat_unread", { _org: orgId }).then(({ data }) => {
      if (!alive) return;
      setCount(((data ?? []) as { unread: number | string }[]).reduce((sum, r) => sum + Number(r.unread || 0), 0));
    });
    return () => {
      alive = false;
    };
  }, [orgId, version]);

  useEffect(() => {
    if (!orgId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(topic(`chat-unread:${orgId}`))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `org_id=eq.${orgId}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(refresh, 300);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [orgId, refresh]);

  useFocusEffect(refresh);

  return orgId ? count : 0;
}
