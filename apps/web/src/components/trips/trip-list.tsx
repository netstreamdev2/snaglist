"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteTrip, finishTrip, updateTrip } from "@/app/actions/trips";
import { IconCheck, IconClose } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import { PURPOSE_LOOK, PURPOSES } from "@/lib/trip-purposes";
import type { MileageTrip } from "@/lib/trip-types";
import { METHOD_LABEL } from "@/lib/trip-types";

const km = (n: number) => n.toLocaleString("en-ZA", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Any trip change in the workspace (phone or console) re-reads the page, batched. */
export function TripsLive({ orgId }: { orgId: string }) {
  const router = useRouter();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`live-trips:${orgId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "trips", filter: `org_id=eq.${orgId}` }, () => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => router.refresh(), 300);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [orgId, router]);
  return null;
}

function PurposeTag({ purpose }: { purpose: string }) {
  const look = PURPOSE_LOOK[purpose];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden="true" className="size-2" style={{ background: look?.kit.bg ?? "var(--color-ink-3)" }} />
      {purpose}
    </span>
  );
}

/* ── On the road: trips started on the phone, not finished yet ── */

export function OnTheRoad({ trips, me, readOnly }: { trips: MileageTrip[]; me: string; readOnly: boolean }) {
  return (
    <section className="grid gap-2" aria-label="On the road">
      {trips.map((t) => (
        <RoadCard key={t.id} t={t} mine={t.personId === me && !readOnly} />
      ))}
    </section>
  );
}

function RoadCard({ t, mine }: { t: MileageTrip; mine: boolean }) {
  const [end, setEnd] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="toast-in flex flex-wrap items-center gap-4 bg-forest-900 px-5 py-4 text-paper">
      <span aria-hidden="true" className="relative grid size-3 place-items-center">
        <span className="absolute size-3 animate-ping bg-sand-400 opacity-60 motion-reduce:hidden" />
        <span className="size-2.5 bg-sand-400" />
      </span>
      <Avatar id={t.personId} size={34} />
      <div className="min-w-0 flex-1">
        <p className="print-label text-sand-400">On the road since {t.date.split(" ").pop()}</p>
        <p className="truncate font-display text-[20px] leading-tight">
          {t.person.split(" ")[0]} · {t.purpose}
          {t.client && <em className="text-sand-400"> · {t.client}</em>}
        </p>
        <p className="font-mono text-[12px] text-sand-300">Set off at {t.startKm?.toLocaleString("en-ZA")} km{t.from ? ` · ${t.from}` : ""}</p>
      </div>
      {mine && (
        <form
          className="flex items-stretch"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await finishTrip(t.id, end);
              setMsg(r.ok ? r.message : r.error);
            });
          }}
        >
          <input value={end} onChange={(e) => setEnd(e.target.value.replace(/\D/g, "").slice(0, 7))} inputMode="numeric" placeholder="Odometer now" aria-label="Odometer now" className="w-36 bg-forest-950 px-3 font-mono text-[15px] text-paper outline-none placeholder:text-forest-500" />
          <button disabled={!end || pending} className="h-11 bg-sand-400 px-4 text-[14px] font-bold text-forest-950 disabled:opacity-50">
            {pending ? "Saving…" : "I've arrived"}
          </button>
        </form>
      )}
      {msg && <p className="w-full text-[13px] text-sand-300">{msg}</p>}
    </div>
  );
}

/* ── Every trip, with editing for your own ─────────────────── */

export function TripList({ trips, me, readOnly }: { trips: MileageTrip[]; me: string; readOnly: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const rows = [...trips].reverse();
  return (
    <div className="overflow-x-auto border border-sand-300 bg-paper">
      <table className="w-full min-w-[820px] text-left text-[13.5px]">
        <thead className="bg-forest-800 text-paper">
          <tr>
            {["Date", "Person", "Purpose", "Client · ticket", "How", "From → to", "Odometer", "Km", ""].map((h, i) => (
              <th key={i} className={cn("print-label px-3 py-2.5 font-normal", h === "Km" && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t, i) => {
            const mine = t.personId === me && !readOnly;
            const open = editing === t.id;
            return (
              <FragmentRow key={t.id} t={t} i={i} mine={mine} open={open} onEdit={() => setEditing(open ? null : t.id)} onDone={() => setEditing(null)} />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FragmentRow({ t, i, mine, open, onEdit, onDone }: { t: MileageTrip; i: number; mine: boolean; open: boolean; onEdit: () => void; onDone: () => void }) {
  return (
    <>
      <tr className={cn("rise border-t border-sand-200 hover:bg-sand-50", open && "bg-forest-50")} style={{ ["--i" as string]: Math.min(i, 12) }}>
        <td className="px-3 py-2.5 font-mono text-[12px] whitespace-nowrap text-ink-2">{t.date}</td>
        <td className="px-3 py-2.5 whitespace-nowrap text-ink">
          <span className="inline-flex items-center gap-2">
            <Avatar id={t.personId} size={22} />
            {t.person}
          </span>
        </td>
        <td className="px-3 py-2.5 text-ink-2">
          <PurposeTag purpose={t.purpose} />
        </td>
        <td className="px-3 py-2.5 text-ink-2">{[t.client, t.ticket].filter(Boolean).join(" · ") || "—"}</td>
        <td className="px-3 py-2.5 whitespace-nowrap text-ink-2">{METHOD_LABEL[t.method]}</td>
        <td className="max-w-[220px] truncate px-3 py-2.5 text-ink-3" title={[t.from, t.to].filter(Boolean).join(" → ")}>
          {t.from || t.to ? `${t.from ?? "?"} → ${t.to ?? "?"}` : "—"}
        </td>
        <td className="px-3 py-2.5 font-mono text-[12px] whitespace-nowrap text-ink-3">{t.startKm !== null && t.endKm !== null ? `${t.startKm} → ${t.endKm}` : "—"}</td>
        <td className="px-3 py-2.5 text-right font-mono text-ink">{km(t.km)}</td>
        <td className="px-2 py-1.5 text-right">
          {mine && (
            <button type="button" onClick={onEdit} aria-expanded={open} className="border border-sand-300 px-2.5 py-1 text-[12px] font-semibold text-forest-700 hover:bg-paper">
              {open ? "Close" : "Edit"}
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="border-t border-forest-700/30 bg-forest-50">
          <td colSpan={9} className="px-3 py-3">
            <TripEditor t={t} onDone={onDone} />
          </td>
        </tr>
      )}
    </>
  );
}

function TripEditor({ t, onDone }: { t: MileageTrip; onDone: () => void }) {
  const whole = t.method === "route" || t.method === "manual";
  const [purpose, setPurpose] = useState(PURPOSES.includes(t.purpose) ? t.purpose : "Other");
  const [client, setClient] = useState(t.client ?? "");
  const [note, setNote] = useState(t.note ?? "");
  const [kmText, setKmText] = useState(String(t.km));
  const [startKm, setStartKm] = useState(String(t.startKm ?? ""));
  const [endKm, setEndKm] = useState(String(t.endKm ?? ""));
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const field = "h-10 border border-sand-300 bg-paper px-3 text-[14px] outline-none focus:border-forest-700";

  return (
    <div className="toast-in grid gap-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Purpose">
        {PURPOSES.map((p) => {
          const on = purpose === p;
          const { kit } = PURPOSE_LOOK[p]!;
          return (
            <button key={p} type="button" role="radio" aria-checked={on} onClick={() => setPurpose(p)} className="h-9 border px-3 text-[13px] font-semibold" style={on ? { background: kit.bg, color: kit.fg, borderColor: kit.bg } : { borderColor: "var(--color-sand-300)", background: "var(--color-paper)" }}>
              {p}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {whole ? (
          <label className="flex items-center gap-2 text-[13px] text-ink-3">
            Km
            <input value={kmText} onChange={(e) => setKmText(e.target.value)} inputMode="decimal" className={cn(field, "w-28 font-mono")} />
          </label>
        ) : (
          <>
            <label className="flex items-center gap-2 text-[13px] text-ink-3">
              Start
              <input value={startKm} onChange={(e) => setStartKm(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={cn(field, "w-28 font-mono")} />
            </label>
            <label className="flex items-center gap-2 text-[13px] text-ink-3">
              Arrival
              <input value={endKm} onChange={(e) => setEndKm(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={cn(field, "w-28 font-mono")} />
            </label>
          </>
        )}
        <input value={client} onChange={(e) => setClient(e.target.value)} placeholder="Client or place" aria-label="Client or place" maxLength={120} className={cn(field, "min-w-48 flex-1")} />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" aria-label="Note" maxLength={500} className={cn(field, "min-w-48 flex-1")} />
      </div>
      {t.method === "route" && <p className="text-[12px] text-ink-3">This was a map route of {km(t.km)} km. Change the kilometres only if the drive really differed.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await updateTrip(t.id, { purpose, client, note, km: kmText, startKm, endKm: endKm || null });
              setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
              if (r.ok) window.setTimeout(onDone, 700);
            })
          }
          className="flex h-10 items-center gap-2 bg-forest-700 px-4 text-[14px] font-semibold text-paper hover:bg-forest-800 disabled:opacity-50"
        >
          <IconCheck size={16} /> Save
        </button>
        {confirm ? (
          <span className="flex items-center gap-2 border border-breach bg-[#fbe9e6] px-3 py-1.5 text-[13px] text-breach">
            Delete this trip for good?
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deleteTrip(t.id);
                  setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
                })
              }
              className="bg-breach px-2.5 py-1 font-semibold text-paper"
            >
              Delete
            </button>
            <button type="button" onClick={() => setConfirm(false)} aria-label="Keep it" className="grid size-7 place-items-center">
              <IconClose size={14} />
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="h-10 border border-sand-300 px-4 text-[14px] font-semibold text-breach hover:bg-paper">
            Delete
          </button>
        )}
        {msg && <span className={cn("text-[13px]", msg.ok ? "text-forest-700" : "text-breach")}>{msg.text}</span>}
      </div>
    </div>
  );
}
