import type { Metadata } from "next";
import { Logo, LogoMark } from "@/components/brand/logo";
import { SignedOffStamp } from "@/components/brand/signed-off-stamp";
import { IconBuilding, IconChevronsUpDown, IconHardHat, IconShield, IconTicket } from "@/components/icons";
import { LoginForm } from "@/components/login/login-form";
import { TicketCard } from "@/components/ticket-card";
import { tenant, tickets } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "Sign in",
};

const showcase = [tickets[0], tickets[1], tickets[5]];

function ShowcaseStack() {
  return (
    <div className="relative h-[360px] w-full max-w-[460px]" inert aria-hidden="true">
      <TicketCard
        ticket={showcase[2]}
        className="drift absolute top-0 left-[6%] w-[74%] opacity-90"
        style={{ "--tilt": "-3deg", "--d": "-2s" } as React.CSSProperties}
      />
      <TicketCard
        ticket={showcase[1]}
        className="drift absolute top-[114px] right-0 w-[80%]"
        style={{ "--tilt": "2.5deg", "--d": "-4.5s" } as React.CSSProperties}
      />
      <TicketCard
        ticket={showcase[0]}
        className="drift absolute top-[228px] left-0 w-[84%]"
        style={{ "--tilt": "-1.5deg", "--d": "-1s" } as React.CSSProperties}
      />
      <SignedOffStamp className="absolute -top-9 -right-3 size-28 rotate-12 text-sand-400" />
    </div>
  );
}

const proofs = [
  { icon: IconTicket, title: "One ticket, start to finish", text: "From the first call to the customer's signature." },
  { icon: IconHardHat, title: "Built for the field", text: "Routes, kilometres and sign-off on the phone." },
  { icon: IconShield, title: "Walled off by design", text: "Every company's data is kept apart, always." },
];

/** The workspace (tenant) you're signing in to, as a compact switcher. */
function WorkspaceSwitch() {
  return (
    <button
      type="button"
      className="group mb-8 flex w-[280px] max-w-full items-center gap-3 border border-sand-300 bg-paper p-1.5 pr-2 text-left shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors hover:border-sand-500"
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
    <main className="grid min-h-dvh bg-sand-200 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Brand panel — desktop */}
      <aside className="grain-dark relative hidden flex-col overflow-hidden bg-forest-900 p-10 text-on-dark lg:flex xl:p-12">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(120%_80%_at_0%_0%,rgb(37_93_80/0.9),transparent_60%),radial-gradient(90%_70%_at_100%_100%,rgb(20_62_53/0.9),transparent_70%)]"
        />

        <div className="rise flex items-center justify-between">
          <Logo className="h-9 w-auto text-on-dark" />
          <span className="print-label border border-on-dark/20 px-2.5 py-1.5 text-on-dark-2">Service desk · Field · Dev</span>
        </div>

        <div className="flex flex-1 items-center justify-center py-6">
          <ShowcaseStack />
        </div>

        <div className="rise max-w-xl" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="font-display text-[52px] leading-[1.02] font-[420] text-paper xl:text-[60px]">
            Every snag,
            <br />
            <span className="display-italic text-sand-400">signed off.</span>
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-on-dark-2">
            Support calls, site visits and dev fixes, tracked as one ticket from the first report to the customer&rsquo;s signature.
          </p>
        </div>

        <ul className="rise mt-8 grid grid-cols-3 gap-6 border-t border-on-dark/10 pt-6" style={{ "--i": 3 } as React.CSSProperties}>
          {proofs.map(({ icon: Icon, title, text }) => (
            <li key={title} className="space-y-2">
              <Icon size={22} className="text-sand-400" />
              <p className="text-[13px] font-semibold text-paper">{title}</p>
              <p className="text-[12.5px] leading-relaxed text-on-dark-3">{text}</p>
            </li>
          ))}
        </ul>
      </aside>

      {/* Sign-in */}
      <section className="grain relative flex min-h-dvh flex-col px-5 pt-0 pb-6 sm:px-10 lg:px-14 lg:pt-5 xl:px-20">
        {/* Mobile brand header */}
        <div className="grain-dark relative -mx-5 overflow-hidden bg-forest-900 px-6 pt-7 pb-8 text-on-dark sm:-mx-10 sm:px-10 lg:hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(90%_120%_at_100%_0%,rgb(37_93_80/0.9),transparent_65%)]"
          />
          <div className="flex items-center justify-between">
            <Logo className="h-7 w-auto text-on-dark" />
            <SignedOffStamp className="size-16 -rotate-12 text-sand-400" />
          </div>
          <p className="mt-6 font-display text-[34px] leading-[1.05] text-paper">
            Every snag, <span className="display-italic text-sand-400">signed off.</span>
          </p>
        </div>

        <div className="hidden justify-end lg:flex">
          <p className="text-sm text-ink-2">
            New to Snaglist?{" "}
            <a href="#" className="font-semibold text-forest-700 underline-offset-4 hover:underline">
              Book a walkthrough
            </a>
          </p>
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
          <div className="rise">
            <WorkspaceSwitch />
            <h1 className="font-display text-[44px] leading-[1.02] font-[420] text-ink sm:text-5xl">
              Welcome <span className="display-italic text-forest-700">back.</span>
            </h1>
            <p className="mt-3 text-[15px] text-ink-2">Sign in to pick up where your team left off.</p>
          </div>

          <div className="rise mt-9" style={{ "--i": 1 } as React.CSSProperties}>
            <LoginForm />
          </div>

          <p
            className="rise mt-8 border-l-2 border-forest-700 bg-sand-100/80 px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-2"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <strong className="font-semibold text-ink">Preview build.</strong> Sign-in isn&rsquo;t connected yet, so any work email and password will open
            the dashboard.
          </p>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-3">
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
