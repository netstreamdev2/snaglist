"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { endSupportAccess } from "@/app/actions/support";
import type { SupportGrant } from "@/lib/support";
import { IconShield } from "@/components/icons";

/**
 * Shown to a workspace's admins on every page while Snaglist support can
 * see inside: who opened it, why, and how long is left, with a one-click end.
 */
export function SupportBanner({ grant, orgId }: { grant: SupportGrant; orgId: string }) {
  const router = useRouter();
  const [left, setLeft] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const end = new Date(grant.expiresIso).getTime();
    const tick = () => {
      const m = Math.max(0, Math.round((end - Date.now()) / 60000));
      setLeft(m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m left` : `${m}m left`);
      if (m === 0) router.refresh();
    };
    const first = requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 30000);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
    };
  }, [grant.expiresIso, router]);

  return (
    <div role="status" className="panel-in border-b border-[#e2cc8f] bg-[#f6ecd0] text-[#5c4510]">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <span className="relative grid size-6 shrink-0 place-items-center">
          <span aria-hidden="true" className="ring-out absolute inset-0 border border-[#8a6a1c]" />
          <IconShield size={16} />
        </span>
        <p className="min-w-0 flex-1 text-[13px]">
          <strong className="font-semibold">Snaglist support can see this workspace</strong>
          <span className="opacity-80">
            {" "}
            until {grant.expiresAt}
            {left && <span className="code-tag ml-1 text-[11.5px]">({left})</span>} · opened by {grant.grantedBy}: &ldquo;{grant.reason}&rdquo;
          </span>
        </p>
        <Link href="/administration#support" className="text-[12.5px] font-semibold underline-offset-4 hover:underline">
          Manage
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await endSupportAccess({ orgId });
              if (r.ok) router.refresh();
            })
          }
          className="h-8 border border-[#8a6a1c]/40 bg-paper/70 px-3 text-[12.5px] font-semibold transition hover:bg-paper disabled:opacity-60"
        >
          End now
        </button>
      </div>
    </div>
  );
}
