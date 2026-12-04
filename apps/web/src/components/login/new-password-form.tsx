"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { signOut } from "@/app/actions/auth";
import { IconArrowRight, IconCheck, IconEye, IconEyeOff, IconLock, IconPeople } from "@/components/icons";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";

const box = "group flex h-[52px] items-center border border-sand-300 bg-paper transition-colors hover:border-sand-500 focus-within:border-forest-700";
const input = "h-full min-w-0 flex-1 bg-transparent pr-4 text-[15px] text-ink outline-none placeholder:text-ink-3/70";

/** Choose your own password, replacing the one your account was created with. */
export function NewPasswordForm({ me, email, askName }: { me: string; email: string; askName: boolean }) {
  const id = useId();
  const router = useRouter();
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const rules = [
    { ok: pw.length >= 10, label: "At least 10 characters" },
    { ok: /[a-z]/i.test(pw) && /\d/.test(pw), label: "Letters and a number" },
    { ok: pw.length > 0 && pw === again, label: "Both match" },
  ];
  const cleanName = name.replace(/\s+/g, " ").trim();
  const ready = rules.every((r) => r.ok) && (!askName || cleanName.length >= 2);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || pending || done) return;
    setError(null);
    start(async () => {
      const sb = createClient();
      const auth = sb.auth;
      // The name first: once the password changes, the app opens.
      if (askName) {
        const { data, error: err } = await sb.from("profiles").update({ full_name: cleanName }).eq("id", me).select("id");
        if (err || !data?.length) {
          setError("Your name didn't save. Try again.");
          return;
        }
      }
      const { error: err } = await auth.updateUser({ password: pw });
      if (err) {
        setError(
          err.code === "same_password" ? "That's the starter password. Choose a different one." : err.code === "reauthentication_needed" ? "Sign out and in again, then choose it." : err.code === "weak_password" ? "That one is too easy to guess. Try another." : "That didn't save. Try again.",
        );
        return;
      }
      setDone(true);
      // Anyone else who used the starter password is signed out.
      await auth.signOut({ scope: "others" });
      router.replace("/dashboard");
    });
  }

  return (
    <div>
      <form onSubmit={submit} className="space-y-4">
        {/* So password managers save it against the right account */}
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        {askName && (
          <div className="space-y-2">
            <label htmlFor={`${id}-n`} className="text-[13px] font-semibold text-ink">
              Your name and surname
            </label>
            <div className={box}>
              <IconPeople size={18} className="mx-3.5 shrink-0 text-ink-3 group-focus-within:text-forest-700" />
              <input id={`${id}-n`} type="text" autoComplete="name" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={input} />
            </div>
          </div>
        )}
        <div className="space-y-2">
          <label htmlFor={`${id}-a`} className="text-[13px] font-semibold text-ink">
            New password
          </label>
          <div className={box}>
            <IconLock size={18} className="mx-3.5 shrink-0 text-ink-3 group-focus-within:text-forest-700" />
            <input id={`${id}-a`} type={show ? "text" : "password"} autoComplete="new-password" autoFocus={!askName} maxLength={72} value={pw} onChange={(e) => setPw(e.target.value)} className={input} />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} className="mr-1.5 grid size-9 shrink-0 place-items-center text-ink-3 hover:bg-sand-100 hover:text-ink">
              {show ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            </button>
          </div>
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-b`} className="text-[13px] font-semibold text-ink">
            Type it again
          </label>
          <div className={box}>
            <IconLock size={18} className="mx-3.5 shrink-0 text-ink-3 group-focus-within:text-forest-700" />
            <input id={`${id}-b`} type={show ? "text" : "password"} autoComplete="new-password" maxLength={72} value={again} onChange={(e) => setAgain(e.target.value)} className={input} />
          </div>
        </div>
        <ul className="grid gap-1.5 text-[13px]">
          {rules.map((r) => (
            <li key={r.label} className={cn("flex items-center gap-2 transition-colors", r.ok ? "text-forest-700" : "text-ink-3")}>
              <span className={cn("grid size-4 place-items-center border transition-colors", r.ok ? "border-forest-700 bg-forest-700 text-paper" : "border-sand-400")}>{r.ok && <IconCheck size={11} />}</span>
              {r.label}
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="panel-in border-l-2 border-breach bg-[#fbe9e6] px-3 py-2 text-[13px] font-medium text-breach">
            {error}
          </p>
        )}
        <button disabled={!ready || pending || done} className="flex h-12 w-full items-center justify-center gap-2 bg-forest-700 font-semibold text-paper transition hover:bg-forest-800 active:translate-y-px disabled:opacity-50">
          {done ? "Saved. Opening Snaglist…" : pending ? "Saving…" : "Save and continue"}
          {!pending && !done && <IconArrowRight size={18} />}
        </button>
      </form>
      <form action={signOut} className="mt-4 text-center">
        <button className="text-[13px] font-medium text-ink-3 underline-offset-4 hover:text-ink hover:underline">Sign out</button>
      </form>
    </div>
  );
}
