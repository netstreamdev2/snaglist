import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { enterSupportView } from "@/app/actions/support-session";
import { requireArea } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { liveGrant, loadGrants, loadRequests, openRequest } from "@/lib/support-server";
import { RefreshAt } from "@/components/shell/live-refresh";
import { RequestAccess } from "@/components/org/request-access";
import { IconArrowRight, IconBuilding, IconLock, IconShield } from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";

export const metadata: Metadata = { title: "Organisations" };

// Checked before anything renders, so anyone else gets a real redirect.
export const instant = false;

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-5 py-4">
      <p className="print-label text-ink-3">{label}</p>
      <p className="mt-2 text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink">
        <Odometer value={value} />
      </p>
    </div>
  );
}

type Summary = { org_id: string; people: number; admins: number; invites_open: number };

/**
 * The platform super admin's view: every workspace, at account level.
 * Counts come from a function that returns numbers, not rows. No people,
 * not even admins: looking inside needs that workspace's admins to open
 * support access.
 */
async function Organisations({ ended, inside }: { ended: string | null; inside: string | null }) {
  const supabase = await createClient();
  const [orgs, summaries] = await Promise.all([
    supabase.from("organizations").select("id, name, slug, plan, created_at").order("created_at"),
    supabase.rpc("workspace_summaries"),
  ]);
  const list = orgs.data ?? [];
  const sums = (summaries.data ?? []) as Summary[];
  const [grants, requests] = await Promise.all([loadGrants(list.map((o) => o.id), 3), loadRequests(list.map((o) => o.id), 3)]);

  const rows = list.map((o) => ({
    ...o,
    sum: sums.find((s) => s.org_id === o.id),
    live: liveGrant(grants[o.id]),
    asking: openRequest(requests[o.id]),
    last: requests[o.id]?.[0] ?? null,
  }));
  const endedOrg = ended ? list.find((o) => o.slug === ended) : null;
  const people = sums.reduce((n, s) => n + Number(s.people), 0);
  const openNow = rows.filter((r) => r.live).length;

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">Platform</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Organi<span className="display-italic text-forest-700">sations.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">Every workspace on Snaglist, at account level. Only platform super admins can see this page.</p>
      </header>

      <p className="rise flex items-start gap-3 border-l-2 border-forest-950 bg-forest-950/[0.04] px-4 py-3 text-[13.5px] text-ink-2 [--i:1]">
        <IconShield size={18} className="mt-0.5 shrink-0 text-forest-700" />
        <span>
          <strong className="font-semibold text-ink">Customers hold the key.</strong> You see each workspace&rsquo;s name, plan and numbers. No people, chats or records. To look inside, that
          workspace&rsquo;s admins open support access for a set time, and every page you open is written to their audit log.
        </span>
      </p>

      {endedOrg && (
        <p role="status" className="panel-in flex items-center gap-3 border-l-2 border-sand-500 bg-[#f6ecd0] px-4 py-3 text-[13.5px] text-[#5c4510]">
          <IconLock size={17} className="shrink-0" />
          <span>
            <strong className="font-semibold">Support access to {endedOrg.name} has closed.</strong> You&rsquo;re back at account level.
          </span>
        </p>
      )}

      <section aria-label="Across the platform" className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:2]">
        <Stat label="Workspaces" value={String(list.length)} />
        <Stat label="People" value={String(people)} />
        <Stat label="Workspace admins" value={String(sums.reduce((n, s) => n + Number(s.admins), 0))} />
        <Stat label="Support access open" value={String(openNow)} />
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        {rows.map((o, i) => (
          <section key={o.id} className="paper-edge rise flex flex-col bg-paper" style={{ "--i": i + 3 } as CSSProperties} aria-labelledby={`org-${o.id}`}>
            <header className="flex items-start gap-4 border-b border-sand-300/70 p-5">
              <span className="grid size-12 shrink-0 place-items-center bg-forest-800 text-sand-400">
                <IconBuilding size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={`org-${o.id}`} className="font-display text-[24px] leading-tight font-[450] text-ink">
                  {o.name}
                </h2>
                <p className="code-tag mt-1 text-[11px] text-ink-3">
                  {o.slug}.snaglist.app · {o.plan} plan · since {when.format(new Date(o.created_at))}
                </p>
              </div>
            </header>
            <div className="grid grid-cols-3 divide-x divide-sand-300/70 border-b border-sand-300/70">
              <Stat label="People" value={String(o.sum?.people ?? 0)} />
              <Stat label="Admins" value={String(o.sum?.admins ?? 0)} />
              <Stat label="Invites open" value={String(o.sum?.invites_open ?? 0)} />
            </div>
            {/* Support status */}
            <div className="mt-auto border-t border-sand-300/70 p-5">
              {o.live ? (
                <div className="flex flex-wrap items-center gap-4 border border-[#e2cc8f] bg-[#f6ecd0] p-4 text-[#5c4510]">
                  <span className="relative grid size-10 shrink-0 place-items-center bg-sand-400 text-forest-950">
                    <span aria-hidden="true" className="ring-out absolute -inset-1 border-2 border-sand-500" />
                    <IconShield size={19} />
                  </span>
                  <div className="min-w-0 flex-1 text-[13px]">
                    <p className="font-semibold">Support access open until {o.live.expiresAt}</p>
                    <p className="opacity-80">
                      Opened by {o.live.grantedBy} · {o.live.includeChat ? "chat included" : "no chat"} · &ldquo;{o.live.reason}&rdquo;
                    </p>
                  </div>
                  <RefreshAt iso={o.live.expiresIso} />
                  {inside === o.id ? (
                    <Link href="/dashboard" className="group inline-flex h-10 items-center gap-2 bg-forest-800 px-4 text-[13px] font-semibold text-paper transition hover:bg-forest-900">
                      Return to {o.name.split(" ")[0]}
                      <IconArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  ) : (
                    <form action={enterSupportView}>
                      <input type="hidden" name="orgId" value={o.id} />
                      <button type="submit" className="group inline-flex h-10 items-center gap-2 bg-forest-800 px-4 text-[13px] font-semibold text-paper transition hover:bg-forest-900">
                        Enter {o.name.split(" ")[0]}
                        <IconArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <RequestAccess orgId={o.id} orgName={o.name} open={o.asking} last={o.last} />
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ ended?: string | string[] }> }) {
  const viewer = await requireArea("platform");
  const { ended } = await searchParams;
  const slug = typeof ended === "string" && /^[a-z0-9-]{1,40}$/.test(ended) ? ended : null;
  return (
    <Suspense fallback={null}>
      <Organisations ended={slug} inside={viewer.support?.orgId ?? null} />
    </Suspense>
  );
}
