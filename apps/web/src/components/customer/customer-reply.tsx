"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { replyAsCustomer } from "@/app/actions/customer-link";
import { IconSend } from "@/components/icons";

const NAME_KEY = "snaglist:customer-name";
const noop = () => () => {};
const savedName = () => localStorage.getItem(NAME_KEY) ?? "";

/** The customer writes to the team. Their name is remembered on this device only. */
export function CustomerReply({ token }: { token: string }) {
  const router = useRouter();
  // The name they used last time on this device (empty on the server), until they type.
  const saved = useSyncExternalStore(noop, savedName, () => "");
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? saved;
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const send = () =>
    start(async () => {
      const r = await replyAsCustomer(token, name, body);
      if (r.ok) {
        localStorage.setItem(NAME_KEY, name.trim());
        setBody("");
        setMsg({ ok: true, text: "Sent. The team has been told." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });

  return (
    <form
      className="grid gap-2 border border-sand-300 bg-paper p-4"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="grid gap-1">
        <span className="text-[12.5px] font-semibold text-ink">Your name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required className="h-10 border border-sand-300 bg-paper px-3 text-[14px] outline-none focus:border-forest-700" />
      </label>
      <label className="grid gap-1">
        <span className="text-[12.5px] font-semibold text-ink">Message to the team</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
          rows={3}
          maxLength={2000}
          required
          placeholder="Anything we should know? A good time to come, a door code, whether it's working now…"
          className="resize-y border border-sand-300 bg-paper px-3 py-2 text-[14px] outline-none focus:border-forest-700"
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className={msg ? (msg.ok ? "text-[12.5px] font-semibold text-forest-700" : "text-[12.5px] font-semibold text-breach") : "text-[12px] text-ink-3"}>
          {msg ? msg.text : "Only the team on this request sees your message."}
        </p>
        <button type="submit" disabled={pending || !name.trim() || !body.trim()} className="flex h-10 items-center gap-2 bg-forest-700 px-4 text-[14px] font-semibold text-paper transition-colors hover:bg-forest-800 disabled:opacity-50">
          <IconSend size={16} /> {pending ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}

/** Customers have no live connection: check for news every 30 s while the page is in view. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
