"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestSupportAccess, withdrawSupportRequest } from "@/app/actions/support";
import { cn } from "@/lib/cn";
import { durationLabel, type SupportRequest } from "@/lib/support";
import { IconChat, IconCheck, IconClose, IconLock, IconShield } from "@/components/icons";
import { DurationPicker, Switch } from "./support-access";

/* ─────────────────────────────────────────────────────────────
   Support access, from Snaglist's side, on a locked workspace.
   Support can only ask: say why, for how long, and whether chat
   is needed. The workspace's admins decide. Nothing opens here.
   ───────────────────────────────────────────────────────────── */

export function RequestAccess({ orgId, orgName, open, last }: { orgId: string; orgName: string; open: SupportRequest | null; last: SupportRequest | null }) {
  const router = useRouter();
  const [composing, setComposing] = useState(false);
  const [hours, setHours] = useState<number>(24);
  const [reason, setReason] = useState("");
  const [chat, setChat] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; n: number } | null>(null);
  const [pending, startTransition] = useTransition();

  function act(fn: () => ReturnType<typeof requestSupportAccess>, after?: () => void) {
    startTransition(async () => {
      const r = await fn();
      setMessage((m) => ({ ok: r.ok, text: r.ok ? r.message : r.error, n: (m?.n ?? 0) + 1 }));
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  }

  const note = message && (
    <p key={message.n} role="status" className={cn("panel-in mt-3 flex items-center gap-2 border-l-2 px-3 py-2 text-[12.5px]", message.ok ? "border-forest-700 bg-forest-50 text-forest-800" : "border-breach bg-[#fbe9e6] text-breach")}>
      {message.ok ? <IconCheck size={14} strokeWidth={2.4} /> : <IconClose size={14} />}
      {message.text}
    </p>
  );

  // Asked, waiting for the customer.
  if (open) {
    return (
      <div key={`open-${open.id}`}>
        <div className="panel-in relative overflow-hidden border border-[#e2cc8f] bg-[#fbf4e1] p-4 text-[#5c4510]">
          <span aria-hidden="true" className="request-sweep absolute inset-x-0 top-0 h-[3px]" />
          <div className="flex flex-wrap items-center gap-4">
            <span className="relative grid size-10 shrink-0 place-items-center bg-paper text-[#8a6a1c] shadow-[inset_0_0_0_1px_#e2cc8f]">
              <IconShield size={18} />
            </span>
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="font-semibold">
                Waiting for {orgName}&rsquo;s admins
                <span aria-hidden="true" className="waiting-dots ml-0.5" />
              </p>
              <p className="opacity-80">
                Asked {open.createdAt} · {durationLabel(open.hours)} · {open.includeChat ? "with chat" : "no chat"} · &ldquo;{open.reason}&rdquo;
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={() => act(() => withdrawSupportRequest({ requestId: open.id }))}
              className="h-9 border border-[#8a6a1c]/40 bg-paper/70 px-3 text-[12.5px] font-semibold transition hover:bg-paper disabled:opacity-60"
            >
              Withdraw
            </button>
          </div>
        </div>
        {note}
      </div>
    );
  }

  return (
    <div key="locked">
      <div className="flex flex-wrap items-center gap-4 border border-sand-300 bg-sand-50 p-4">
        <span className="grid size-10 shrink-0 place-items-center bg-paper text-ink-3 shadow-[inset_0_0_0_1px_var(--color-sand-300)]">
          <IconLock size={18} />
        </span>
        <p className="min-w-0 flex-1 text-[13px] text-ink-2">
          <span className="font-semibold text-ink">Locked.</span> Only {orgName}&rsquo;s admins can open support access.
          {last?.status === "declined" && <span className="block text-xs text-ink-3">Your last request was declined {last.decidedAt}.</span>}
          {last?.status === "expired" && <span className="block text-xs text-ink-3">Your last request expired unanswered.</span>}
        </p>
        {!composing && (
          <button
            type="button"
            onClick={() => setComposing(true)}
            className="inline-flex h-10 items-center gap-2 bg-forest-800 px-4 text-[13px] font-semibold text-paper transition hover:bg-forest-900"
          >
            <IconShield size={16} />
            Request access
          </button>
        )}
      </div>

      {/* The request form unfolds under the lock */}
      <div className={cn("grid transition-[grid-template-rows] duration-500 ease-soft", composing ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <form
            aria-hidden={!composing}
            onSubmit={(e) => {
              e.preventDefault();
              act(() => requestSupportAccess({ orgId, hours, reason, includeChat: chat }), () => {
                setComposing(false);
                setReason("");
                setChat(false);
              });
            }}
            className="space-y-4 border-x border-b border-sand-300 bg-paper p-4"
          >
            <label className="block">
              <span className="mb-2 flex items-baseline justify-between text-[13px] font-semibold text-ink">
                Why do you need to look?
                <span className={cn("code-tag text-[10.5px] font-normal", reason.length > 200 ? "text-breach" : "text-ink-3")}>{reason.length}/200</span>
              </span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                maxLength={220}
                tabIndex={composing ? 0 : -1}
                placeholder="e.g. Their admin phoned: invites aren’t arriving. I need to check the invitations list."
                className="w-full resize-none border border-sand-300 bg-paper px-3 py-2.5 text-[14px] text-ink transition-colors outline-none placeholder:text-ink-3/80 hover:border-sand-500 focus:border-forest-700"
              />
            </label>
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink">For how long?</p>
              <DurationPicker value={hours} onChange={setHours} />
            </div>
            <div className="flex items-center gap-4 border border-sand-300 p-3.5">
              <IconChat size={19} className={cn("shrink-0 transition-colors", chat ? "text-forest-700" : "text-ink-3")} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-ink">Ask to include chat</p>
                <p className="text-xs text-ink-3">Only if the problem is in chat. Their admins can still say no to it.</p>
              </div>
              <Switch on={chat} onChange={setChat} label="Ask to include chat" />
            </div>
            <p className="border-l-2 border-forest-700 bg-forest-50/70 px-3 py-2 text-[12.5px] text-ink-2">
              {orgName}&rsquo;s admins see this request straight away, with your name and reason. Nothing opens until one of them approves, and it&rsquo;s written to their audit log.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={pending || reason.trim().length < 3}
                className="inline-flex h-10 items-center gap-2 bg-forest-700 px-4 text-[13px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50"
              >
                <IconShield size={16} />
                Send request
              </button>
              <button type="button" onClick={() => setComposing(false)} className="h-10 border border-sand-300 px-4 text-[13px] font-medium text-ink transition hover:border-forest-700">
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
      {note}
    </div>
  );
}
