import Link from "next/link";
import { IconArrowRight } from "@/components/icons";
import { allNavItems } from "./nav";

/** Placeholder for sections that aren't built yet, in the same visual language. */
export function ComingNext({ href }: { href: string }) {
  const item = allNavItems.find((i) => i.href === href);
  if (!item) return null;
  const Icon = item.icon;

  return (
    <div className="mx-auto grid min-h-[calc(100dvh-220px)] max-w-2xl place-items-center py-10">
      <div className="rise w-full text-center">
        <div className="paper-edge mx-auto w-full max-w-[420px] bg-paper text-left" aria-hidden="true">
          <div className="flex items-center gap-5 border-b border-sand-300/70 p-5">
            <span className="grid size-16 shrink-0 place-items-center bg-sand-100 text-forest-700">
              <Icon size={34} strokeWidth={1.4} />
            </span>
            <span className="flex flex-1 flex-col gap-3">
              <span className="h-2.5 w-3/4 bg-sand-300/80" />
              <span className="h-2.5 w-1/2 bg-sand-300/60" />
            </span>
          </div>
          <div className="flex items-center gap-2 px-5 py-4">
            <span className="h-6 w-24 border border-sand-300 bg-sand-50" />
            <span className="h-6 w-16 border border-sand-300 bg-sand-50" />
            <span className="ml-auto size-6 bg-sand-300/70" />
          </div>
        </div>

        <p className="eyebrow mt-10 text-ink-3">Next on the build list</p>
        <h1 className="mt-3 font-display text-[40px] leading-tight font-[420] text-ink">
          <span className="display-italic text-forest-700">{item.label}</span> is coming.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-ink-2">{item.blurb}</p>
        <Link
          href="/dashboard"
          className="mt-8 inline-flex h-11 items-center gap-2 bg-forest-700 px-6 text-sm font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800 focus-visible:shadow-[inset_0_0_0_2px_var(--color-sand-400)] focus-visible:outline-none"
        >
          Back to overview
          <IconArrowRight size={17} />
        </Link>
      </div>
    </div>
  );
}
