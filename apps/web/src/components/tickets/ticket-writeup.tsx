import type { ReactNode } from "react";
import { GlassIcon, HUE } from "@/components/dashboard/glass";
import { IconAlert, IconEye, IconRoute, IconTimer, type IconProps } from "@/components/icons";
import { parseWriteup, type WriteupSection } from "@/lib/ticket-intake";

/*
 * A ticket's details, in glass. Tickets written up when they were logged
 * (lib/ticket-intake.ts formatWriteup) come in parts: what's wrong, what's
 * happening, what we're doing (numbered steps) and how long, each a card
 * in the same colours as when it was written, then the notes from the call
 * folded away. Older tickets are plain text and show as they were written,
 * line breaks kept.
 */

const LOOK: Partial<Record<WriteupSection["key"], { hue: string; icon: (p: IconProps) => ReactNode }>> = {
  wrong: { hue: HUE.brick, icon: IconAlert },
  happening: { hue: HUE.harbour, icon: IconEye },
  doing: { hue: HUE.teal, icon: IconRoute },
  howLong: { hue: HUE.ochre, icon: IconTimer },
};

export function TicketWriteup({ text }: { text: string }) {
  // "Called by: …" is added at the very end when whoever called isn't a contact yet.
  const caller = /\n\nCalled by: ([^\n]+)\s*$/.exec(text);
  const body = caller ? text.slice(0, caller.index) : text;
  const parts = parseWriteup(body);

  if (!parts)
    return (
      <section className="glass-inset rounded-[20px] p-4">
        <header className="mb-2 flex items-center gap-2.5">
          <GlassIcon hue={HUE.brick} size={32}>
            <IconAlert size={15} />
          </GlassIcon>
          <h3 className="text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">What&rsquo;s wrong</h3>
        </header>
        <p className="text-[14.5px] leading-relaxed whitespace-pre-line text-ink">{text || "No details yet."}</p>
      </section>
    );

  const main = parts.filter((p) => p.key !== "notes");
  const notes = parts.find((p) => p.key === "notes");
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {main.map((p, i) => {
          const look = LOOK[p.key];
          return (
            <section key={p.key} className="glass-inset rounded-[20px] p-4 [animation:rise_.45s_var(--ease-soft)_both]" style={{ animationDelay: `${i * 70 + 80}ms` }}>
              <header className="mb-2 flex items-center gap-2.5">
                {look && (
                  <GlassIcon hue={look.hue} size={32}>
                    <look.icon size={15} />
                  </GlassIcon>
                )}
                <h3 className="text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{p.title}</h3>
              </header>
              {p.steps ? (
                <ol className="grid gap-1.5">
                  {p.steps.map((s, j) => (
                    <li key={j} className="flex items-start gap-2.5 text-[14px] leading-relaxed text-ink">
                      <span className="mt-[3px] grid size-[22px] shrink-0 place-items-center rounded-full font-mono text-[10.5px] font-semibold" style={{ background: `color-mix(in oklab, ${look?.hue ?? HUE.teal} 14%, transparent)`, color: look?.hue ?? HUE.teal }}>
                        {j + 1}
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[14px] leading-relaxed whitespace-pre-line text-ink">{p.body}</p>
              )}
            </section>
          );
        })}
      </div>
      {(notes || caller) && (
        <details className="group glass-inset rounded-[20px] px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase marker:hidden">
            Notes from the call{caller ? ` · called by ${caller[1]}` : ""}
            <span className="text-[16px] font-normal transition-transform duration-300 group-open:rotate-45" aria-hidden="true">
              +
            </span>
          </summary>
          {notes && <p className="mt-2 text-[13.5px] leading-relaxed whitespace-pre-line text-ink-2">{notes.body}</p>}
        </details>
      )}
    </div>
  );
}
