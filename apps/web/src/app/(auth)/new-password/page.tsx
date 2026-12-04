import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AnimatedLogo } from "@/components/brand/animated-logo";
import { RevealHeadline } from "@/components/brand/reveal-headline";
import { NewPasswordForm } from "@/components/login/new-password-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose your password" };

/**
 * The first sign-in: an admin made the account, so its first password isn't
 * private yet. getViewer() sends people here until they've changed it.
 */
export default function NewPasswordPage() {
  return (
    <main className="grain grid min-h-dvh place-items-center bg-sand-200 px-5 py-10">
      <div className="w-full max-w-[420px]">
        <AnimatedLogo className="h-8 w-auto text-forest-700" delay={0.05} />
        <RevealHeadline
          as="h1"
          lead="Choose your"
          accent="password."
          delay={0.2}
          className="mt-10 font-display text-[42px] leading-[1.04] font-[420] text-ink"
          accentClassName="display-italic text-forest-700"
        />
        <p className="rise mt-3 text-[15px] text-ink-2 [--i:3]">Your account came with a starter password. Pick one only you know, then you&rsquo;re in.</p>
        <div className="rise mt-8 [--i:4]">
          <Suspense fallback={<p className="text-[14px] text-ink-3">One moment…</p>}>
            <Gate />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function Gate() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");
  const [{ data: due }, { data: profile }] = await Promise.all([
    supabase.from("first_passwords").select("user_id").eq("user_id", id).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", id).maybeSingle<{ full_name: string }>(),
  ]);
  if (!due) redirect("/dashboard");
  return <NewPasswordForm me={id} askName={!profile?.full_name?.trim()} email={typeof data.claims.email === "string" ? data.claims.email : ""} />;
}
