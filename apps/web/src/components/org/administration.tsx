"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useTransition,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  addJobTitle,
  inviteMember,
  setMemberRole,
  setMemberTitle,
  setTitleManagement,
  withdrawInvitation,
  type ActionResult,
} from "@/app/actions/members";
import { cn } from "@/lib/cn";
import { PLATFORM_LABEL, ROLES, roleBlurbs, roleLabels, type Role } from "@/lib/roles";
import {
  IconBadge,
  IconCheck,
  IconClose,
  IconMinus,
  IconPlus,
  IconShield,
} from "@/components/icons";
import { Odometer } from "@/components/ui/odometer";
import { Select, type SelectOption } from "@/components/ui/select";
import type { SupportGrant, SupportRequest } from "@/lib/support";
import { SupportAccess, Switch } from "./support-access";

/* ─────────────────────────────────────────────────────────────
   Administration, on real data. Admins invite people and set each
   person's role (Admin or User) and job title. The server checks
   every change again and the database enforces it a third time;
   every change lands in the audit log.
   ───────────────────────────────────────────────────────────── */

export type AdminData = {
  orgId: string;
  orgName: string;
  meId: string;
  members: {
    userId: string;
    name: string;
    role: Role;
    title: string | null;
    joined: string;
  }[];
  invitations: {
    id: string;
    email: string;
    role: Role;
    title: string;
    invitedBy: string;
    sent: string;
    expires: string;
  }[];
  titles: string[];
  /** Each title, and whether admins marked it as management (a label for People, never access). */
  titleList: { name: string; management: boolean }[];
  events: {
    id: string;
    actor: string;
    action: string;
    subject: string;
    detail: Record<string, string>;
    at: string;
  }[];
  support: {
    grants: SupportGrant[];
    visits: { who: string; what: string; at: string }[];
    request: SupportRequest | null;
  };
};

const ROLE_TONE: Record<Role, string> = {
  admin: "border-forest-700 bg-forest-800 text-paper",
  operations: "border-[#8a5a1c] bg-[#f6ead6] text-[#6b4210]",
  user: "border-sand-300 bg-sand-50 text-ink-2",
};

function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={cn(
        "print-label inline-flex h-6 shrink-0 items-center border px-1.5",
        ROLE_TONE[role],
      )}
    >
      {roleLabels[role]}
    </span>
  );
}

const roleOptions: SelectOption[] = ROLES.map((r) => ({
  value: r,
  label: roleLabels[r],
  description: roleBlurbs[r],
  badge: <RoleBadge role={r} />,
}));

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
  ).toUpperCase();
}

function Tile({ name, dashed }: { name: string; dashed?: boolean }) {
  return (
    <span
      className={cn(
        "grid size-[38px] shrink-0 place-items-center text-[13px] font-semibold",
        dashed
          ? "border border-dashed border-sand-500 text-ink-3"
          : "bg-forest-100 text-forest-800",
      )}
      aria-hidden="true"
    >
      {dashed ? "@" : initials(name)}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-5 py-4">
      <p className="print-label text-ink-3">{label}</p>
      <p className="mt-2 text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink">
        <Odometer value={value} />
      </p>
    </div>
  );
}

function describe(e: AdminData["events"][number]): ReactNode {
  const role = (r?: string) =>
    r === "admin" || r === "user" ? roleLabels[r] : r;
  switch (e.action) {
    case "member.added":
      return (
        <>
          added <b className="font-semibold text-ink">{e.subject}</b> as{" "}
          {role(e.detail.role)} · {e.detail.title}
        </>
      );
    case "member.role_changed":
      return (
        <>
          changed <b className="font-semibold text-ink">{e.subject}</b>&rsquo;s
          role from {role(e.detail.from)} to {role(e.detail.to)}
        </>
      );
    case "member.title_changed":
      return (
        <>
          changed <b className="font-semibold text-ink">{e.subject}</b>&rsquo;s
          title from {e.detail.from ?? "none"} to {e.detail.to}
        </>
      );
    case "member.removed":
      return (
        <>
          removed <b className="font-semibold text-ink">{e.subject}</b> from the
          workspace
        </>
      );
    case "invite.sent":
      return (
        <>
          invited <b className="font-semibold text-ink">{e.subject}</b> as{" "}
          {role(e.detail.role)} · {e.detail.title}
        </>
      );
    case "support.granted":
      return (
        <>
          opened{" "}
          <b className="font-semibold text-ink">Snaglist support access</b>
          {e.detail.include_chat ? " (chat included)" : ""}: &ldquo;
          {e.detail.reason}&rdquo;
        </>
      );
    case "support.requested":
      return (
        <>
          (Snaglist support) asked for access for {e.detail.hours}h
          {String(e.detail.include_chat) === "true" ? ", with chat" : ""}:
          &ldquo;{e.detail.reason}&rdquo;
        </>
      );
    case "support.declined":
      return (
        <>
          declined <b className="font-semibold text-ink">Snaglist support</b>
          &rsquo;s request
        </>
      );
    case "support.withdrawn":
      return <>(Snaglist support) withdrew their request</>;
    case "support.ended":
      return (
        <>
          ended{" "}
          <b className="font-semibold text-ink">Snaglist support access</b>
        </>
      );
    case "support.viewed":
      return (
        <>
          (Snaglist support) viewed{" "}
          <b className="font-semibold text-ink">{e.detail.what}</b>
        </>
      );
    case "title.management_on":
      return (
        <>
          marked <b className="font-semibold text-ink">{e.detail.title}</b> as a
          management title
        </>
      );
    case "title.management_off":
      return (
        <>
          unmarked <b className="font-semibold text-ink">{e.detail.title}</b> as
          a management title
        </>
      );
    case "invite.withdrawn":
      return (
        <>
          withdrew the invitation for{" "}
          <b className="font-semibold text-ink">{e.subject}</b>
        </>
      );
    default:
      return e.action;
  }
}

type Mark = "yes" | "no" | "own" | "ask";
// Platform super admin · Admin · Operations · User (2026-12-08).
const MATRIX: { what: string; marks: [Mark, Mark, Mark, Mark]; note?: string }[] = [
  { what: "See workspace names, plans and counts on Snaglist", marks: ["yes", "no", "no", "no"] },
  { what: "See the overview, tickets, clients, sites and chat", marks: ["ask", "yes", "yes", "yes"], note: "Platform super admins only while this workspace's admins open support access, read only." },
  { what: "Log tickets, move the ones they're on, sign off jobs", marks: ["no", "yes", "yes", "yes"] },
  { what: "Assign and reassign tickets; change desk and priority", marks: ["no", "yes", "no", "no"] },
  { what: "Open a private ticket", marks: ["no", "own", "own", "own"], note: "Only whoever logged it, the people on it and the people picked: not even other admins." },
  { what: "Sales: deals, revenue and renewals", marks: ["no", "yes", "yes", "no"] },
  { what: "Operations: suppliers, deliveries and stock", marks: ["no", "yes", "yes", "no"] },
  { what: "PA tools: notes, diary and reminders for people", marks: ["no", "yes", "no", "no"] },
  { what: "Open Administration and Management", marks: ["no", "yes", "no", "no"] },
  { what: "Invite people and set roles and titles", marks: ["no", "yes", "no", "no"] },
  { what: "Create workspaces", marks: ["yes", "no", "no", "no"] },
];

function MarkCell({ mark }: { mark: Mark }) {
  if (mark === "yes")
    return (
      <span
        className="grid size-6 place-items-center bg-forest-700 text-paper"
        title="Allowed"
      >
        <IconCheck size={14} strokeWidth={2.4} />
      </span>
    );
  if (mark === "own")
    return (
      <span className="print-label border border-forest-200 bg-forest-50 px-1.5 py-1 text-forest-800">
        Own only
      </span>
    );
  if (mark === "ask")
    return (
      <span className="print-label border border-[#ecc9a6] bg-[#fbf0e4] px-1.5 py-1 text-[#8a3f06]">
        Your call
      </span>
    );
  return (
    <span
      className="grid size-6 place-items-center text-sand-500"
      title="Not allowed"
    >
      <IconMinus size={14} />
    </span>
  );
}

/** readOnly: Snaglist support during a support session sees everything an admin sees, with every control switched off. */
export function Administration({
  data,
  readOnly = false,
}: {
  data: AdminData;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<
    "members" | "invites" | "support" | "roles" | "audit"
  >("members");
  // The support banners link here with #support (also while already on this page).
  useEffect(() => {
    const open = () => {
      if (window.location.hash === "#support") setTab("support");
      if (window.location.hash === "#titles") setTab("roles");
    };
    const frame = requestAnimationFrame(open);
    window.addEventListener("hashchange", open);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", open);
    };
  }, []);
  const supportLive = data.support.grants.some((g) => g.state === "live");
  const [notice, setNotice] = useState<{
    ok: boolean;
    text: string;
    n: number;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const [inviteRole, setInviteRole] = useState<string>("user");
  const [inviteTitle, setInviteTitle] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");

  const titleOptions: SelectOption[] = data.titles.map((t) => ({
    value: t,
    label: t,
  }));

  function run(action: () => Promise<ActionResult>, after?: () => void) {
    startTransition(async () => {
      const result = await action();
      setNotice((n) => ({
        ok: result.ok,
        text: result.ok ? result.message : result.error,
        n: (n?.n ?? 0) + 1,
      }));
      if (result.ok) {
        after?.();
        router.refresh();
      }
    });
  }

  function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "");
    const form = e.currentTarget;
    run(
      () =>
        inviteMember({
          orgId: data.orgId,
          email,
          role: inviteRole,
          title: inviteTitle ?? "",
        }),
      () => form.reset(),
    );
  }

  const titleFooter = (close: () => void) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const name = newTitle;
        run(
          () => addJobTitle({ orgId: data.orgId, name }),
          () => {
            setInviteTitle(name.trim());
            setNewTitle("");
            close();
          },
        );
      }}
      className="flex items-center gap-2 p-2"
    >
      <input
        value={newTitle}
        onChange={(e) => setNewTitle(e.target.value)}
        placeholder="Add a title, e.g. Network engineer"
        className="h-9 min-w-0 flex-1 border border-sand-300 px-2.5 text-[13px] outline-none focus:border-forest-700"
      />
      <button
        type="submit"
        className="inline-flex h-9 items-center gap-1 bg-forest-700 px-3 text-[12.5px] font-semibold text-paper hover:bg-forest-800"
      >
        <IconPlus size={14} strokeWidth={2} />
        Add
      </button>
    </form>
  );

  const admins = data.members.filter((m) => m.role === "admin").length;
  const tabs = [
    { key: "members" as const, label: "Members", n: data.members.length },
    {
      key: "invites" as const,
      label: "Invitations",
      n: data.invitations.length,
    },
    { key: "support" as const, label: "Support access" },
    { key: "roles" as const, label: "Roles & access" },
    { key: "audit" as const, label: "Audit log", n: data.events.length },
  ];

  return (
    <div className="mx-auto max-w-[1480px] space-y-6">
      <header className="rise">
        <p className="eyebrow mb-2 text-ink-3">Organisation</p>
        <h1 className="font-display text-[38px] leading-[1.05] font-[420] text-ink sm:text-[44px]">
          Admin
          <span className="display-italic text-forest-700">istration.</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-2">
          People, roles and access for {data.orgName}.
        </p>
      </header>

      <p className="rise flex items-start gap-3 border-l-2 border-forest-700 bg-forest-50/70 px-4 py-3 text-[13.5px] text-ink-2 [--i:1]">
        <IconShield size={18} className="mt-0.5 shrink-0 text-forest-700" />
        <span>
          <strong className="font-semibold text-ink">
            Admins only, enforced on the server.
          </strong>{" "}
          Users can&rsquo;t open this page or Management, and the database
          refuses their changes even if they try directly. Every change below is
          recorded in the audit log.
        </span>
      </p>

      <section
        aria-label="At a glance"
        className="paper-edge rise grid grid-cols-2 divide-sand-300/70 bg-paper max-lg:divide-y lg:grid-cols-4 lg:divide-x [--i:2]"
      >
        <Stat label="Members" value={String(data.members.length)} />
        <Stat label="Admins" value={String(admins)} />
        <Stat label="Users" value={String(data.members.length - admins)} />
        <Stat
          label="Invitations open"
          value={String(data.invitations.length)}
        />
      </section>

      {readOnly && (
        <p
          role="note"
          className="rise flex items-start gap-3 border-l-2 border-sand-500 bg-[#f6ecd0] px-4 py-3 text-[13.5px] text-[#5c4510] [--i:3]"
        >
          <IconShield size={18} className="mt-0.5 shrink-0" />
          <span>
            <strong className="font-semibold">Support view: read only.</strong>{" "}
            You see what {data.orgName}&rsquo;s admins see. Inviting, changing
            roles and titles, and support access are switched off, and the
            database refuses them too.
          </span>
        </p>
      )}

      {/* Invite */}
      {!readOnly && (
        <section
          aria-labelledby="invite-title"
          className="paper-edge rise bg-paper p-5 [--i:3]"
        >
          <h2
            id="invite-title"
            className="font-display text-[22px] font-[450] text-ink"
          >
            Invite someone
          </h2>
          <p className="mt-1 text-[13px] text-ink-3">
            A new hire, a contractor, anyone who should work in {data.orgName}.
            Choose their role, then their title.
          </p>
          <form
            onSubmit={invite}
            className="mt-4 grid items-end gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          >
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink">
              Work email
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                placeholder="name@netstream.test"
                className="min-h-11 border border-sand-300 bg-paper px-3 text-[14px] font-normal transition-colors outline-none hover:border-sand-500 focus:border-forest-700"
              />
            </label>
            <Select
              label="Role"
              options={roleOptions}
              value={inviteRole}
              onChange={setInviteRole}
              name="role"
            />
            <Select
              label="Title"
              options={titleOptions}
              value={inviteTitle}
              onChange={setInviteTitle}
              placeholder="Choose a title"
              name="title"
              footer={titleFooter}
            />
            <button
              type="submit"
              disabled={pending || !inviteTitle}
              className="inline-flex min-h-11 items-center justify-center gap-2 bg-forest-700 px-5 text-[13.5px] font-semibold text-paper transition hover:bg-forest-800 disabled:opacity-50"
            >
              <IconPlus size={16} strokeWidth={2} />
              Send invite
            </button>
          </form>
          {notice && (
            <p
              key={notice.n}
              role="status"
              className={cn(
                "panel-in mt-4 flex items-center gap-2 border-l-2 px-3 py-2 text-[13px]",
                notice.ok
                  ? "border-forest-700 bg-forest-50 text-forest-800"
                  : "border-breach bg-[#fbe9e6] text-breach",
              )}
            >
              {notice.ok ? (
                <IconCheck size={15} strokeWidth={2.4} />
              ) : (
                <IconClose size={15} />
              )}
              {notice.text}
            </p>
          )}
        </section>
      )}

      <div
        role="tablist"
        aria-label="Administration"
        className="rise flex overflow-x-auto border-b border-sand-300 [--i:4]"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "relative flex h-11 shrink-0 items-center gap-2 px-4 text-[14px] font-medium transition-colors first:pl-0",
              tab === t.key ? "text-ink" : "text-ink-3 hover:text-ink",
            )}
          >
            {t.label}
            {t.n !== undefined && (
              <span
                className={cn(
                  "code-tag text-[11px]",
                  tab === t.key ? "text-forest-700" : "text-ink-3",
                )}
              >
                {t.n}
              </span>
            )}
            {t.key === "support" && (
              <span
                className={cn(
                  "relative grid size-2 place-items-center",
                  supportLive || data.support.request ? "" : "opacity-40",
                )}
                title={
                  supportLive
                    ? "Open"
                    : data.support.request
                      ? "Support is asking for access"
                      : "Locked"
                }
              >
                {(supportLive || data.support.request) && (
                  <span
                    aria-hidden="true"
                    className="ring-out absolute -inset-1 border border-sand-500"
                  />
                )}
                <span
                  className={cn(
                    "size-2",
                    supportLive
                      ? "bg-sand-500"
                      : data.support.request
                        ? "bg-[#c9a54a]"
                        : "bg-forest-700",
                  )}
                />
              </span>
            )}
            <span
              aria-hidden="true"
              className={cn(
                "absolute right-4 bottom-[-1px] h-[2px] origin-left bg-forest-700 transition-transform duration-300",
                tab === t.key ? "scale-x-100" : "scale-x-0",
                t.key === "members" ? "left-0" : "left-4",
              )}
            />
          </button>
        ))}
      </div>

      {/* Every control below is switched off in a support view (a disabled fieldset disables them all). */}
      <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
        {tab === "members" && (
          <ul
            key="members"
            className="panel-in flex flex-col gap-2"
            aria-label="Members"
          >
            {data.members.map((m, i) => (
              <li
                key={m.userId}
                className="card-lift rise grid items-center gap-x-5 gap-y-2 bg-paper p-3.5 md:grid-cols-[minmax(0,1fr)_220px_150px_130px]"
                style={{ "--i": i } as CSSProperties}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Tile name={m.name} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-ink">
                      {m.name}
                      {m.userId === data.meId && (
                        <span className="font-normal text-ink-3"> (you)</span>
                      )}
                    </span>
                    <span className="code-tag block text-[10.5px] text-ink-3">
                      Joined {m.joined}
                    </span>
                  </span>
                </span>
                <Select
                  compact
                  label={`Title for ${m.name}`}
                  options={titleOptions}
                  value={m.title}
                  onChange={(title) =>
                    run(() =>
                      setMemberTitle({
                        orgId: data.orgId,
                        userId: m.userId,
                        title,
                      }),
                    )
                  }
                  disabled={pending}
                />
                <Select
                  compact
                  label={`Role for ${m.name}`}
                  options={roleOptions}
                  value={m.role}
                  onChange={(role) =>
                    run(() =>
                      setMemberRole({
                        orgId: data.orgId,
                        userId: m.userId,
                        role,
                      }),
                    )
                  }
                  disabled={pending}
                />
                <span className="md:text-right">
                  <RoleBadge role={m.role} />
                </span>
              </li>
            ))}
          </ul>
        )}

        {tab === "invites" && (
          <section key="invites" className="panel-in" aria-label="Invitations">
            {data.invitations.length ? (
              <ul className="flex flex-col gap-2">
                {data.invitations.map((inv, i) => (
                  <li
                    key={inv.id}
                    className="card-lift rise grid items-center gap-x-5 gap-y-2 bg-paper p-3.5 md:grid-cols-[minmax(0,1fr)_220px_auto]"
                    style={{ "--i": i } as CSSProperties}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Tile name={inv.email} dashed />
                      <span className="min-w-0">
                        <span className="code-tag block truncate text-[13px] font-semibold text-ink">
                          {inv.email}
                        </span>
                        <span className="block text-xs text-ink-3">
                          Invited by {inv.invitedBy} · {inv.sent} · expires{" "}
                          {inv.expires}
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2 text-[13px] text-ink-2">
                      <RoleBadge role={inv.role} /> {inv.title}
                    </span>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        run(() =>
                          withdrawInvitation({ orgId: data.orgId, id: inv.id }),
                        )
                      }
                      className="h-9 border border-sand-300 px-3 text-[12.5px] font-medium text-ink transition hover:border-breach hover:text-breach"
                    >
                      Withdraw
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border border-dashed border-sand-400 bg-paper/60 px-6 py-10 text-center text-sm text-ink-3">
                No open invitations.
              </p>
            )}
            <p className="mt-3 text-xs text-ink-3">
              An invited person joins automatically, with the role and title you
              chose, as soon as their account&rsquo;s email is confirmed.
              Invitation emails switch on once email sending is set up.
            </p>
          </section>
        )}

        {tab === "support" && (
          <div key="support" className="panel-in" id="support">
            <SupportAccess
              orgId={data.orgId}
              orgName={data.orgName}
              grants={data.support.grants}
              visits={data.support.visits}
              request={data.support.request}
            />
          </div>
        )}

        {tab === "roles" && (
          <section
            key="roles"
            className="paper-edge panel-in overflow-x-auto bg-paper"
            aria-label="Roles and access"
          >
            <table className="w-full min-w-[780px] text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-sand-300">
                  <th className="p-4 font-semibold text-ink">
                    What they can do
                  </th>
                  <th className="w-44 p-4 text-center">
                    <span className="print-label inline-flex h-7 items-center border border-forest-950 bg-forest-950 px-2 text-sand-400">
                      {PLATFORM_LABEL}
                    </span>
                  </th>
                  {(["admin", "operations", "user"] as Role[]).map((r) => (
                    <th key={r} className="w-32 p-4 text-center">
                      <RoleBadge role={r} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATRIX.map((row, i) => (
                  <tr
                    key={row.what}
                    className="rise border-b border-sand-300/60 last:border-0"
                    style={{ "--i": i } as CSSProperties}
                  >
                    <td className="p-4 text-ink">
                      {row.what}
                      {row.note && (
                        <span className="mt-0.5 block text-xs text-[#8a3f06]">
                          {row.note}
                        </span>
                      )}
                    </td>
                    {row.marks.map((mark, j) => (
                      <td key={j} className="p-4">
                        <span className="flex justify-center">
                          <MarkCell mark={mark} />
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-sand-300 px-4 py-3 text-xs text-ink-3">
              Platform super admins run Snaglist itself and are granted only in
              the database. A job title is a label: it never gives access on its
              own.
            </p>
          </section>
        )}

        {tab === "roles" && (
          <section
            key="titles"
            id="titles"
            className="paper-edge panel-in bg-paper [--d:0.08s]"
            aria-labelledby="titles-heading"
          >
            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-sand-300/70 px-5 py-4">
              <div>
                <h2
                  id="titles-heading"
                  className="font-display text-[20px] font-[450] text-ink"
                >
                  Job titles
                </h2>
                <p className="mt-0.5 text-[13px] text-ink-3">
                  Mark the titles that count as management. They show under
                  People → Management &amp; Admins, next to the Admins. No
                  access changes.
                </p>
              </div>
              <span className="code-tag text-[11px] text-ink-3">
                {data.titleList.filter((t) => t.management).length} of{" "}
                {data.titleList.length} marked
              </span>
            </header>
            <ul className="divide-y divide-sand-300/60">
              {data.titleList.map((t, i) => {
                const holders = data.members.filter(
                  (m) => m.title === t.name,
                ).length;
                return (
                  <li
                    key={t.name}
                    className="rise flex items-center gap-4 px-5 py-3"
                    style={{ "--i": Math.min(i, 12) } as CSSProperties}
                  >
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center transition-colors duration-500",
                        t.management
                          ? "bg-[#fbf4e1] text-[#8a6a1c] shadow-[inset_0_0_0_1px_#e2cc8f]"
                          : "bg-sand-100 text-ink-3",
                      )}
                    >
                      <IconBadge size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">
                        {t.name}
                      </span>
                      <span className="block text-xs text-ink-3">
                        {holders
                          ? `${holders} ${holders === 1 ? "person" : "people"}`
                          : "Nobody yet"}
                        {t.management ? " · management" : ""}
                      </span>
                    </span>
                    <Switch
                      on={t.management}
                      label={`${t.name} counts as management`}
                      onChange={(management) =>
                        run(() =>
                          setTitleManagement({
                            orgId: data.orgId,
                            name: t.name,
                            management,
                          }),
                        )
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {tab === "audit" && (
          <section
            key="audit"
            className="paper-edge panel-in bg-paper"
            aria-label="Audit log"
          >
            {data.events.length ? (
              <ol className="divide-y divide-sand-300/70">
                {data.events.map((ev, i) => (
                  <li
                    key={ev.id}
                    className="rise flex items-center gap-3 px-5 py-3"
                    style={{ "--i": Math.min(i, 12) } as CSSProperties}
                  >
                    <Tile name={ev.actor} />
                    <p className="min-w-0 flex-1 text-[13.5px] text-ink-2">
                      <span className="font-semibold text-ink">{ev.actor}</span>{" "}
                      {describe(ev)}
                    </p>
                    <time className="code-tag shrink-0 text-[11px] text-ink-3">
                      {ev.at}
                    </time>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="px-5 py-10 text-center text-sm text-ink-3">
                Nothing recorded yet.
              </p>
            )}
            <p className="border-t border-sand-300 px-5 py-3 text-xs text-ink-3">
              Written by the database itself. Nobody can edit or delete these
              entries through the app.
            </p>
          </section>
        )}
      </fieldset>
    </div>
  );
}
