"use client";

import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { IconArrowRight, IconCheck, IconEye, IconEyeOff, IconKey, IconLink, IconLock, IconMail } from "@/components/icons";

/**
 * A sharp field: hairline border, icon inside on the left, the input.
 * Focus turns the icon and border forest and draws a bar along the bottom edge.
 */
function Field({
  label,
  icon,
  trailing,
  aside,
  invalid,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; icon: ReactNode; trailing?: ReactNode; aside?: ReactNode; invalid?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[13px] font-semibold text-ink">
          {label}
        </label>
        {aside}
      </div>
      <div
        className={cn(
          "group relative flex h-[52px] border bg-paper shadow-[0_6px_14px_rgb(16_36_31/0.04)] transition-colors duration-200",
          invalid ? "border-breach" : "border-sand-300 hover:border-sand-500 focus-within:border-forest-700 hover:focus-within:border-forest-700",
        )}
      >
        <span className="grid w-12 shrink-0 place-items-center text-ink-3 transition-colors duration-200 group-focus-within:text-forest-700">{icon}</span>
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

export function LoginForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<{ field: "email" | "password"; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError({ field: "email", message: "Enter the email address you use for work." });
      return;
    }
    if (!password) {
      setError({ field: "password", message: "Enter your password." });
      return;
    }
    setError(null);
    // Auth isn't wired yet: Supabase sign-in replaces this navigation.
    startTransition(() => router.push("/dashboard"));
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
      />

      <Field
        label="Password"
        name="password"
        type={showPassword ? "text" : "password"}
        autoComplete="current-password"
        placeholder="••••••••••"
        icon={<IconLock size={18} />}
        invalid={error?.field === "password"}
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
            {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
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
        <p role="alert" className="flex items-center gap-2 border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">
          {error.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="group relative mt-2 flex h-12 w-full items-center justify-center gap-2 overflow-hidden bg-forest-700 font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition hover:bg-forest-800 focus-visible:shadow-[inset_0_0_0_2px_var(--color-sand-400)] focus-visible:outline-none active:translate-y-px disabled:cursor-wait disabled:opacity-90"
      >
        <span className="absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgb(255_255_255/0.14)_50%,transparent_70%)] bg-[length:250%_100%] bg-[position:120%_0] transition-[background-position] duration-700 group-hover:bg-[position:-20%_0]" />
        {pending ? (
          <>
            <span className="size-4 animate-spin border-2 border-paper/30 border-t-paper" aria-hidden="true" />
            Signing you in…
          </>
        ) : (
          <>
            Sign in
            <IconArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-0.5" />
          </>
        )}
      </button>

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
    </form>
  );
}
