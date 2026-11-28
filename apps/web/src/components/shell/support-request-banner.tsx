import Link from "next/link";
import type { SupportRequest } from "@/lib/support";
import { durationLabel } from "@/lib/support";
import { IconArrowRight, IconShield } from "@/components/icons";

/**
 * Shown to a workspace's admins on every page while Snaglist support is
 * asking to look inside. Nothing is open yet; "Review" goes to the answer.
 */
export function SupportRequestBanner({ request }: { request: SupportRequest }) {
  return (
    <div role="status" className="panel-in relative overflow-hidden border-b border-[#e2cc8f] bg-[#fbf4e1] text-[#5c4510]">
      <span aria-hidden="true" className="request-sweep absolute inset-x-0 bottom-0 h-[2px]" />
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <span className="relative grid size-6 shrink-0 place-items-center">
          <span aria-hidden="true" className="ring-out absolute inset-0 border border-[#8a6a1c]" />
          <IconShield size={16} />
        </span>
        <p className="min-w-0 flex-1 text-[13px]">
          <strong className="font-semibold">Snaglist support is asking to look inside</strong>
          <span className="opacity-80">
            {" "}
            for {durationLabel(request.hours)}
            {request.includeChat ? ", with chat" : ""} · {request.requesterName}: &ldquo;{request.reason}&rdquo;
          </span>
        </p>
        <Link href="/administration#support" className="group inline-flex h-8 items-center gap-1.5 bg-forest-800 px-3 text-[12.5px] font-semibold text-paper transition hover:bg-forest-900">
          Review
          <IconArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}
