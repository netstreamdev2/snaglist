import type { Metadata } from "next";
import { AnimatedLogo } from "@/components/brand/animated-logo";
import { LogoMark } from "@/components/brand/logo";
import { RevealHeadline } from "@/components/brand/reveal-headline";
import { SignedOffStamp } from "@/components/brand/signed-off-stamp";
import { IconBuilding, IconChevronsUpDown, IconHardHat, IconShield, IconTicket } from "@/components/icons";
import { BrandPanel } from "@/components/login/brand-panel";
import { LoginForm } from "@/components/login/login-form";
import { SnagStory, SnagTicker } from "@/components/login/snag-story";
import { tenant } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Sign in",
};

const proofs = [
  { icon: IconTicket, title: "One ticket, start to finish", text: "From the customer's call to their signature." },
  { icon: IconHardHat, title: "Built for the field", text: "Routes, kilometres and sign-off on the phone." },
  { icon: IconShield, title: "Walled off by design", text: "Every company's data is kept apart, always." },
];

/** The workspace (tenant) you're signing in to, as a compact switcher. */
function WorkspaceSwitch() {
  return (
    <button
      type="button"
      className="group mb-8 flex w-[300px] max-w-full items-center gap-3 border border-sand-300 bg-paper p-1.5 pr-2 text-left shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors hover:border-sand-500"
      aria-label={`Workspace: ${tenant.name}. Change workspace`}
    >
      <span className="grid size-10 shrink-0 place-items-center bg-forest-700 text-paper">
        <IconBuilding size={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center leading-tight">
        <span className="truncate text-[13.5px] font-semibold text-ink">{tenant.name}</span>
        <span className="code-tag truncate text-[10px] text-ink-3">{tenant.subdomain}.snaglist.app</span>
      </span>
      <span className="grid w-8 place-items-center text-ink-3 transition-colors group-hover:text-ink">
        <IconChevronsUpDown size={16} />
      </span>
    </button>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh grid-cols-1 bg-sand-200 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Brand panel — desktop. Leans toward the pointer; the live story plays in the middle. */}
      <BrandPanel className="grain-dark relative hidden flex-col overflow-hidden bg-forest-900 p-10 text-on-dark lg:flex xl:p-12">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(120%_80%_at_0%_0%,rgb(37_93_80/0.9),transparent_60%),radial-gradient(90%_70%_at_100%_100%,rgb(20_62_53/0.9),transparent_70%)]"
        />
        <div aria-hidden="true" className="aurora absolute -top-1/4 -left-1/4 -z-10 size-[85%] bg-[radial-gradient(closest-side,rgb(59_111_97/0.42),transparent)]" />
        <div aria-hidden="true" className="spotlight absolute inset-0 -z-10" />

        <div className="flex items-center justify-between">
          <AnimatedLogo className="h-9 w-auto text-on-dark" delay={0.1} />
          <span className="rise print-label border border-on-dark/20 px-2.5 py-1.5 text-on-dark-2 [--i:4]">Service desk · Field · Dev</span>
        </div>

        <div className="flex flex-1 items-center justify-center py-8">
          <SnagStory />
        </div>

        <div className="max-w-xl">
          <RevealHeadline
            lead="Every snag,"
            accent="signed off."
            stacked
            delay={0.35}
            className="font-display text-[52px] leading-[1.04] font-[420] text-paper xl:text-[60px]"
            accentClassName="display-italic text-sand-400"
          />
          <p className="rise mt-5 max-w-md text-[15px] leading-relaxed text-on-dark-2 [--i:8]">
            Support calls, site visits and dev fixes, tracked as one ticket from the customer&rsquo;s call to their signature.
          </p>
        </div>

        <ul className="mt-8 grid grid-cols-3 gap-6 border-t border-on-dark/10 pt-6">
          {proofs.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rise space-y-2" style={{ "--i": 10 + i } as React.CSSProperties}>
              <Icon size={22} className="text-sand-400" />
              <p className="text-[13px] font-semibold text-paper">{title}</p>
              <p className="text-[12.5px] leading-relaxed text-on-dark-3">{text}</p>
            </li>
          ))}
        </ul>
      </BrandPanel>

      {/* Sign-in */}
      <section className="grain relative flex min-h-dvh flex-col px-5 pt-0 pb-6 sm:px-10 lg:px-14 lg:pt-5 xl:px-20">
        {/* Mobile brand header: the same story, told compactly */}
        <div className="grain-dark relative -mx-5 overflow-hidden bg-forest-900 px-6 pt-7 pb-7 text-on-dark sm:-mx-10 sm:px-10 lg:hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(90%_120%_at_100%_0%,rgb(37_93_80/0.9),transparent_65%)]"
          />
          <div aria-hidden="true" className="aurora absolute -top-1/2 -right-1/3 -z-10 size-[110%] bg-[radial-gradient(closest-side,rgb(59_111_97/0.38),transparent)]" />
          <div className="flex items-center justify-between">
            <AnimatedLogo className="h-7 w-auto text-on-dark" delay={0.05} />
            <SignedOffStamp className="slam size-16 text-sand-400 [--d:1.35s] [--stamp-r:-12deg]" />
          </div>
          <RevealHeadline
            as="p"
            lead="Every snag,"
            accent="signed off."
            delay={0.3}
            className="mt-6 font-display text-[34px] leading-[1.08] text-paper"
            accentClassName="display-italic text-sand-400"
          />
          <SnagTicker />
        </div>

        <div className="hidden justify-end lg:flex">
          <p className="rise text-sm text-ink-2 [--i:3]">
            New to Snaglist?{" "}
            <a href="#" className="font-semibold text-forest-700 underline-offset-4 hover:underline">
              Book a walkthrough
            </a>
          </p>
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
          <div className="rise [--i:1]">
            <WorkspaceSwitch />
          </div>
          <RevealHeadline
            as="h1"
            lead="Welcome"
            accent="back."
            delay={0.25}
            className="font-display text-[44px] leading-[1.04] font-[420] text-ink sm:text-5xl"
            accentClassName="display-italic text-forest-700"
          />
          <p className="rise mt-3 text-[15px] text-ink-2 [--i:4]">Sign in to pick up where your team left off.</p>

          <div className="rise mt-9 [--i:5]">
            <LoginForm />
          </div>
        </div>

        <footer className="rise flex flex-wrap items-center justify-between gap-3 text-xs text-ink-3 [--i:7]">
          <span className="inline-flex items-center gap-2">
            <LogoMark className="h-4 w-auto text-forest-700" />© 2026 Snaglist
          </span>
          <nav className="flex gap-5" aria-label="Legal">
            <a href="#" className="hover:text-ink">
              Privacy
            </a>
            <a href="#" className="hover:text-ink">
              Terms
            </a>
            <a href="#" className="hover:text-ink">
              Status
            </a>
          </nav>
        </footer>
      </section>
    </main>
  );
}
