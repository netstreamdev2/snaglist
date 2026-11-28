"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { signIn, type SignInError } from "@/app/actions/auth";
import { cn } from "@/lib/cn";
import { ENTRANCE_KEY, prefersReducedMotion, wait } from "@/lib/motion";
import { IconArrowRight, IconCheck, IconEye, IconEyeOff, IconKey, IconLink, IconLock, IconMail } from "@/components/icons";

const EMAIL = /^\S+@\S+\.\S+$/;

/** A pen-drawn tick, for the email field and the button. */
function Tick({ className, delay = 0, duration = 0.35, strokeWidth = 2.4 }: { className?: string; delay?: number; duration?: number; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="draw" style={{ "--d": `${delay}s`, "--dur": `${duration}s` } as CSSProperties} />
    </svg>
  );
}

/**
 * A sharp field: hairline border, icon inside on the left, the input.
 * Focus turns the icon and border forest and draws a bar along the bottom edge.
 * Each new error makes the field give a short shake.
 */
function Field({
  label,
  icon,
  trailing,
  aside,
  invalid,
  shake = 0,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; icon: ReactNode; trailing?: ReactNode; aside?: ReactNode; invalid?: boolean; shake?: number }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shake || !invalid || prefersReducedMotion()) return;
    box.current?.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-7px)" },
        { transform: "translateX(6px)" },
        { transform: "translateX(-4px)" },
        { transform: "translateX(2px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 420, easing: "ease-out" },
    );
  }, [shake, invalid]);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[13px] font-semibold text-ink">
          {label}
        </label>
        {aside}
      </div>
      <div
        ref={box}
        className={cn(
          "group relative flex h-[52px] border bg-paper shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors duration-200",
          invalid ? "border-breach" : "border-sand-300 hover:border-sand-500 focus-within:border-forest-700 hover:focus-within:border-forest-700",
        )}
      >
        <span className="grid w-12 shrink-0 place-items-center text-ink-3 transition-[color,transform] duration-300 ease-soft group-focus-within:-translate-y-px group-focus-within:scale-110 group-focus-within:text-forest-700">
          {icon}
        </span>
        <input
          id={id}
          aria-invalid={invalid || undefined}
          className="h-full min-w-0 flex-1 bg-transparent pr-4 text-[15px] text-ink outline-none placeholder:text-ink-3/70"
          {...input}
        />
        {trailing && <span className="grid shrink-0 place-items-center pr-1.5">{trailing}</span>}
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 -bottom-px h-[2px] origin-left transition-transform duration-300",
            invalid ? "scale-x-100 bg-breach" : "scale-x-0 bg-forest-700 group-focus-within:scale-x-100",
          )}
        />
      </div>
    </div>
  );
}

/**
 * After a good sign-in: a green panel grows out of the button to fill the
 * screen, a tick draws, and it says welcome. The app shell's entrance
 * curtain then picks up from this exact frame.
 */
function SuccessFlood({ from, name }: { from: DOMRect; name: string }) {
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const start = `inset(${from.top}px ${window.innerWidth - from.right}px ${window.innerHeight - from.bottom}px ${from.left}px)`;
    const reduced = prefersReducedMotion();
    el.animate(
      [
        { clipPath: start, backgroundColor: "#1a4f43" },
        { clipPath: "inset(0px 0px 0px 0px)", backgroundColor: "#0f2e27" },
      ],
      { duration: reduced ? 0 : 720, delay: reduced ? 0 : 280, easing: "cubic-bezier(0.7, 0, 0.2, 1)", fill: "both" },
    );
  }, [from]);

  return createPortal(
    <div ref={panel} aria-hidden="true" className="grain-dark fixed inset-0 z-[70] grid place-items-center bg-forest-900 text-paper">
      <div className="flex flex-col items-center gap-5 px-6 text-center">
        <span className="grid size-20 place-items-center border border-on-dark/20">
          <Tick className="size-12 text-sand-400" delay={0.7} duration={0.45} strokeWidth={1.8} />
        </span>
        <p className="font-display text-[30px] leading-tight font-[420] sm:text-[38px]">
          <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
            <span className="word-in [--d:0.85s]">
              Welcome back{name ? "," : "."}
              {name && <span className="display-italic text-sand-400"> {name}.</span>}
            </span>
          </span>
        </p>
      </div>
    </div>,
    document.body,
  );
}

export function LoginForm() {
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [emailOk, setEmailOk] = useState(false);
  const [error, setError] = useState<SignInError | null>(null);
  const [shake, setShake] = useState(0);
  const [success, setSuccess] = useState<{ from: DOMRect; name: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function fail(next: SignInError) {
    setError(next);
    setShake((s) => s + 1);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || success) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");

    if (!EMAIL.test(email)) return fail({ field: "email", message: "Enter the email address you use for work." });
    if (!password) return fail({ field: "password", message: "Enter your password." });
    setError(null);

    // Read `?next=` in the browser so the sign-in page stays fully static.
    // The action only accepts same-site paths.
    const next = new URLSearchParams(window.location.search).get("next") ?? undefined;

    startTransition(async () => {
      const result = await signIn(email, password, next);
      if (!result.ok) return fail({ field: result.field, message: result.message });

      const rect = button.current?.getBoundingClientRect();
      if (rect) setSuccess({ from: rect, name: result.firstName });
      try {
        sessionStorage.setItem(ENTRANCE_KEY, String(Date.now()));
      } catch {
        // Storage blocked: the dashboard just skips its entrance.
      }
      await wait(prefersReducedMotion() ? 0 : 1650);
      router.replace(result.next);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field
        label="Work email"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        placeholder="you@company.com"
        icon={<IconMail size={18} />}
        invalid={error?.field === "email"}
        shake={error?.field === "email" ? shake : 0}
        onChange={(e) => setEmailOk(EMAIL.test(e.currentTarget.value.trim()))}
        trailing={
          <span className="grid size-9 place-items-center text-forest-700" aria-hidden="true">
            {emailOk && <Tick className="size-[18px]" />}
          </span>
        }
      />

      <Field
        label="Password"
        name="password"
        type={showPassword ? "text" : "password"}
        autoComplete="current-password"
        placeholder="••••••••••"
        icon={<IconLock size={18} />}
        invalid={error?.field === "password"}
        shake={error?.field === "password" ? shake : 0}
        aside={
          <a href="#" className="text-[13px] font-medium text-forest-700 underline-offset-4 hover:underline">
            Forgot password?
          </a>
        }
        trailing={
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="grid size-9 place-items-center text-ink-3 transition hover:bg-sand-100 hover:text-ink"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
          >
            <span key={String(showPassword)} className="pop-in grid place-items-center [--d:0s]">
              {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            </span>
          </button>
        }
      />

      <label className="flex cursor-pointer items-center gap-3 text-sm text-ink-2 select-none">
        <span className="relative grid size-5 place-items-center">
          <input
            type="checkbox"
            name="remember"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="peer size-5 cursor-pointer appearance-none border border-sand-500 bg-paper transition outline-none checked:border-forest-700 checked:bg-forest-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700"
          />
          <IconCheck size={14} strokeWidth={2.4} className="pointer-events-none absolute text-paper opacity-0 transition peer-checked:opacity-100" />
        </span>
        Keep me signed in on this device
      </label>

      {error && (
        <p key={`${error.field}-${shake}`} role="alert" className="panel-in flex items-center gap-2 border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">
          {error.message}
        </p>
      )}

      <button
        ref={button}
        type="submit"
        disabled={pending || Boolean(success)}
        className="group relative mt-2 flex h-12 w-full items-center justify-center gap-2 overflow-hidden bg-forest-700 font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800 focus-visible:shadow-[inset_0_0_0_2px_var(--color-sand-400)] focus-visible:outline-none active:translate-y-px disabled:cursor-wait"
      >
        <span className="absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgb(255_255_255/0.14)_50%,transparent_70%)] bg-[length:250%_100%] bg-[position:120%_0] transition-[background-position] duration-700 group-hover:bg-[position:-20%_0]" />
        {success ? (
          <span key="done" className="panel-in inline-flex items-center gap-2">
            <Tick className="size-5 text-sand-400" delay={0.05} />
            Signed in
          </span>
        ) : pending ? (
          <span key="busy" className="panel-in inline-flex items-center gap-2">
            Signing you in…
          </span>
        ) : (
          <span key="idle" className="inline-flex items-center gap-2">
            Sign in
            <IconArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-1" />
          </span>
        )}
        {pending && !success && (
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden">
            <span className="sweep block h-full w-1/3 bg-sand-400" />
          </span>
        )}
      </button>

      <p role="status" className="sr-only">
        {success ? "Signed in. Opening your dashboard." : pending ? "Signing you in." : ""}
      </p>

      <div className="flex items-center gap-4 py-1 text-xs text-ink-3">
        <span className="h-px flex-1 bg-sand-300" />
        or continue with
        <span className="h-px flex-1 bg-sand-300" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          className="flex h-11 items-center justify-center gap-2 border border-sand-300 bg-paper text-sm font-medium text-ink transition hover:border-forest-700 hover:bg-sand-50"
        >
          <IconLink size={18} className="text-forest-700" />
          Email me a link
        </button>
        <button
          type="button"
          className="flex h-11 items-center justify-center gap-2 border border-sand-300 bg-paper text-sm font-medium text-ink transition hover:border-forest-700 hover:bg-sand-50"
        >
          <IconKey size={18} className="text-forest-700" />
          Company SSO
        </button>
      </div>

      {success && <SuccessFlood from={success.from} name={success.name} />}
    </form>
  );
}
