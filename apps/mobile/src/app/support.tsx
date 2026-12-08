import { goBack } from "@/lib/nav";
import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SupportCard } from "@/components/support-card";
import { ScreenHeader, T } from "@/components/ui";
import { loadSupport, type Grant, type Request } from "@/lib/data";
import { useAuth } from "@/lib/session";
import { supabase, topic } from "@/lib/supabase";
import { color } from "@/lib/theme";
import { glassBackdrop } from "@/components/glass";

/** Support access, for admins: answer Snaglist support's request, or watch and end live access. */
export default function Support() {
  const insets = useSafeAreaInsets();
  const { viewer } = useAuth();
  const orgId = viewer?.role === "admin" ? viewer.workspace?.id : undefined;
  const [state, setState] = useState<{ live: Grant | null; request: Request | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (orgId) setState(await loadSupport(orgId));
  }, [orgId]);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    loadSupport(orgId).then((s) => live && setState(s));
    const ch = supabase
      .channel(topic(`support-screen:${orgId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "support_grants", filter: `org_id=eq.${orgId}` }, () => void loadSupport(orgId).then((s) => live && setState(s)))
      .on("postgres_changes", { event: "*", schema: "public", table: "support_requests", filter: `org_id=eq.${orgId}` }, () => void loadSupport(orgId).then((s) => live && setState(s)))
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, [orgId]);

  return (
    <View style={{ flex: 1, ...glassBackdrop, paddingTop: insets.top + 6 }}>
      <ScreenHeader eyebrow="Admins only" title="Support access" onBack={() => goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[color.forest700]}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {!orgId ? (
          <T>Only your workspace&apos;s admins manage support access.</T>
        ) : state ? (
          <SupportCard key={state.request?.id ?? state.live?.id ?? "locked"} orgId={orgId} me={viewer!.id} live={state.live} request={state.request} onChange={load} />
        ) : null}
        <T v="small">
          Snaglist support can&apos;t see inside your workspace unless an admin lets them in, for a set time. Every page they open is in your activity log. Grant access without a request from the web dashboard.
        </T>
      </ScrollView>
    </View>
  );
}
