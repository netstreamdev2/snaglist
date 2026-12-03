import type { SupabaseClient } from "@supabase/supabase-js";
import { MESSAGE_COLS, messageFromRow, slaWords, STATUS_LABEL, type ChatChannel, type ChatFile, type ChatMessage, type ChatPerson, type ChatReaction, type ChatTranscript, type ParsedCommand } from "./chat-core";

/*
 * Chat reads and writes, as the signed-in person (row-level security
 * decides everything). Takes the Supabase client, so the phone keeps an
 * exact copy (apps/mobile/src/lib/chat-data.ts): keep the two identical.
 */

export async function loadChannels(sb: SupabaseClient, orgId: string, me: string, people: ChatPerson[]): Promise<ChatChannel[]> {
  const [{ data: rows }, { data: counts }] = await Promise.all([
    sb.from("chat_channels").select("id, kind, name, topic, dm_a, dm_b, created_at").eq("org_id", orgId).order("created_at"),
    sb.rpc("chat_unread", { _org: orgId }),
  ]);
  const byId = new Map(((counts ?? []) as { channel_id: string; unread: number; last_at: string | null }[]).map((c) => [c.channel_id, c]));
  const names = new Map(people.map((p) => [p.id, p.name]));
  return (rows ?? []).map((r) => {
    const other = r.kind === "dm" ? (r.dm_a === me ? r.dm_b : r.dm_a) : null;
    const c = byId.get(r.id);
    return {
      id: r.id,
      kind: r.kind === "dm" ? "dm" : "channel",
      name: other ? (names.get(other) ?? "Someone") : r.name,
      topic: r.topic,
      other,
      unread: Number(c?.unread ?? 0),
      lastAt: c?.last_at ?? r.created_at,
    } satisfies ChatChannel;
  });
}

/** The latest messages (or those before a time), oldest first. */
export async function loadMessages(sb: SupabaseClient, channelId: string, before?: string, limit = 60): Promise<ChatMessage[]> {
  let q = sb.from("chat_messages").select(MESSAGE_COLS).eq("channel_id", channelId).order("created_at", { ascending: false }).limit(limit);
  if (before) q = q.lt("created_at", before);
  const { data } = await q;
  return (data ?? []).map(messageFromRow).reverse();
}

export async function loadMessage(sb: SupabaseClient, id: string): Promise<ChatMessage | null> {
  const { data } = await sb.from("chat_messages").select(MESSAGE_COLS).eq("id", id).maybeSingle();
  return data ? messageFromRow(data) : null;
}

export async function loadReactions(sb: SupabaseClient, messageIds: string[]): Promise<Record<string, ChatReaction[]>> {
  const out: Record<string, ChatReaction[]> = {};
  if (!messageIds.length) return out;
  const { data } = await sb.from("chat_reactions").select("message_id, user_id, emoji, created_at").in("message_id", messageIds).order("created_at");
  for (const id of messageIds) out[id] = [];
  for (const r of data ?? []) {
    const list = (out[r.message_id] ??= []);
    const e = list.find((x) => x.emoji === r.emoji);
    if (e) e.users.push(r.user_id);
    else list.push({ emoji: r.emoji, users: [r.user_id] });
  }
  return out;
}

/** Voice note transcripts for these messages, by file path (RLS: only conversations you can see). */
export async function loadTranscripts(sb: SupabaseClient, messageIds: string[]): Promise<Record<string, ChatTranscript>> {
  const out: Record<string, ChatTranscript> = {};
  if (!messageIds.length) return out;
  const { data } = await sb.from("chat_transcripts").select("path, language, body, english").in("message_id", messageIds);
  for (const t of data ?? []) out[t.path] = t as ChatTranscript;
  return out;
}

/** Signed links for files (an hour). */
export async function signFiles(sb: SupabaseClient, paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await sb.storage.from("chat-files").createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}

export async function sendMessage(sb: SupabaseClient, m: { orgId: string; channelId: string; body: string; replyTo?: string | null; files?: ChatFile[]; kind?: "text" | "command" }): Promise<{ message: ChatMessage } | { error: string }> {
  const { data, error } = await sb
    .from("chat_messages")
    .insert({ org_id: m.orgId, channel_id: m.channelId, body: m.body, reply_to: m.replyTo ?? null, files: m.files ?? [], kind: m.kind ?? "text" })
    .select(MESSAGE_COLS)
    .single();
  if (error || !data) return { error: error?.message?.includes("uploading") ? error.message : error?.code === "23514" ? (error.message ?? "That can't be sent.") : "That didn't send. Check your connection and try again." };
  return { message: messageFromRow(data) };
}

export async function editMessage(sb: SupabaseClient, id: string, body: string) {
  const { error } = await sb.from("chat_messages").update({ body }).eq("id", id);
  return error ? "That didn't save." : null;
}

export async function deleteMessage(sb: SupabaseClient, id: string) {
  const { error } = await sb.from("chat_messages").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  return error ? "That didn't delete." : null;
}

export async function toggleReaction(sb: SupabaseClient, messageId: string, emoji: string, me: string, on: boolean) {
  const { error } = on ? await sb.from("chat_reactions").insert({ message_id: messageId, emoji }) : await sb.from("chat_reactions").delete().eq("message_id", messageId).eq("user_id", me).eq("emoji", emoji);
  return error ? "That reaction didn't save." : null;
}

export const markRead = (sb: SupabaseClient, channelId: string) => sb.rpc("mark_chat_read", { _channel: channelId }).then(() => undefined);

export async function openDm(sb: SupabaseClient, orgId: string, other: string): Promise<string | null> {
  const { data } = await sb.rpc("open_dm", { _org: orgId, _other: other });
  return typeof data === "string" ? data : null;
}

/* ── Commands ─────────────────────────────────────────────── */

/** Runs a parsed command. Returns a line to post (as a "command" message), a conversation to open, or an error. */
export async function runCommand(sb: SupabaseClient, ctx: { orgId: string; channel: ChatChannel; people: ChatPerson[] }, cmd: ParsedCommand): Promise<{ post?: string; open?: string; error?: string }> {
  const name = (id: string) => ctx.people.find((p) => p.id === id)?.name.split(" ")[0] ?? "someone";
  const ticket = async (n: number) => (await sb.from("tickets").select("id, number, title, status, sla_due_at, sla_paused_at, closed_at, assignee, ticket_assignees(user_id, is_lead)").eq("org_id", ctx.orgId).eq("number", n).maybeSingle()).data;

  switch (cmd.name) {
    case "error":
      return { error: cmd.message };
    case "dm": {
      const id = await openDm(sb, ctx.orgId, cmd.person);
      return id ? { open: id } : { error: "Couldn't open that conversation." };
    }
    case "sla": {
      const t = await ticket(cmd.ticket);
      if (!t) return { error: `No ticket SNG-${cmd.ticket} here.` };
      return { post: `@SNG-${t.number} SLA: ${slaWords(t.sla_due_at, t.sla_paused_at, t.closed_at)} · ${STATUS_LABEL[t.status] ?? t.status}` };
    }
    case "status": {
      const t = await ticket(cmd.ticket);
      if (!t) return { error: `No ticket SNG-${cmd.ticket} here.` };
      const { data, error } = await sb.from("tickets").update({ status: cmd.status }).eq("id", t.id).select("id");
      if (error || !data?.length) return { error: "Only the people on that ticket, or an admin, can move it." };
      return { post: `moved @SNG-${t.number} to ${STATUS_LABEL[cmd.status]}` };
    }
    case "assign": {
      const t = await ticket(cmd.ticket);
      if (!t) return { error: `No ticket SNG-${cmd.ticket} here.` };
      const current = (t.ticket_assignees ?? []) as { user_id: string; is_lead: boolean }[];
      const team = [...new Set([...current.map((a) => a.user_id), ...cmd.people])];
      const lead = current.find((a) => a.is_lead)?.user_id ?? cmd.people[0]!;
      const { error } = await sb.rpc("set_ticket_assignees", { _ticket: t.id, _people: team, _lead: lead });
      if (error) return { error: error.message?.includes("admin") || error.code === "42501" ? "Only admins can put other people on a ticket." : "That didn't assign. Try again." };
      return { post: `put ${cmd.people.map((p) => `@${name(p)}`).join(", ")} on @SNG-${t.number}` };
    }
    case "log": {
      const desk = ["support", "field", "dev"].includes(ctx.channel.name) ? ctx.channel.name : "support";
      const { data, error } = await sb.from("tickets").insert({ org_id: ctx.orgId, title: cmd.title, desk, priority: cmd.priority }).select("number").single();
      if (error || !data) return { error: "That ticket didn't log. Try again." };
      return { post: `logged @SNG-${data.number} · ${cmd.title} · ${cmd.priority[0]!.toUpperCase()}${cmd.priority.slice(1)}` };
    }
  }
}
