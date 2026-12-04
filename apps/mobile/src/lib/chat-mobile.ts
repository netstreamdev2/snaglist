import { useCallback, useSyncExternalStore } from "react";
import { File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import { LIMITS, type ChatFile, type ChatPerson } from "./chat-core";
import { loadDirectory } from "./data";
import { supabase } from "./supabase";

/** A file on the phone, ready to go into a message. */
export type LocalChatFile = { uri: string; kind: ChatFile["kind"]; mime: string; name?: string; size?: number; width?: number; height?: number; duration_ms?: number };

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "video/mp4": "mp4", "video/quicktime": "mov", "video/3gpp": "3gp", "video/webm": "webm", "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/webm": "webm", "audio/3gpp": "3gp" };

/** Uploads a phone file to the conversation (your own folder) and returns what the message carries. */
export async function uploadFromPhone(where: { orgId: string; channelId: string; me: string }, f: LocalChatFile): Promise<ChatFile> {
  const body = await (await fetch(f.uri)).arrayBuffer();
  if (body.byteLength > LIMITS[f.kind]) throw new Error(`${f.kind === "video" ? "Videos" : f.kind === "image" ? "Photos" : "Voice notes"} can be up to ${LIMITS[f.kind] / 1048576} MB.`);
  const mime = f.mime === "image/jpg" ? "image/jpeg" : f.mime;
  const path = `${where.orgId}/${where.channelId}/${where.me}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${EXT[mime] ?? mime.split("/")[1] ?? "bin"}`;
  const { error } = await supabase.storage.from("chat-files").upload(path, body, { contentType: mime, upsert: false });
  if (error) throw new Error("That file didn't upload. Check your signal and try again.");
  return { kind: f.kind, path, mime, size: body.byteLength, name: f.name?.slice(0, 120), width: f.width, height: f.height, duration_ms: f.duration_ms };
}

/** The workspace's people, in chat's shape. */
export async function chatPeople(orgId: string): Promise<ChatPerson[]> {
  const dir = await loadDirectory(orgId);
  return [...dir.values()].map((p) => ({ id: p.id, name: p.name, title: p.title }));
}

/** The last message per conversation, for the list. */
export async function lastMessages(channelIds: string[]): Promise<Record<string, { body: string; author: string | null; at: string; files: number; kind: string; deleted: boolean }>> {
  const out: Record<string, { body: string; author: string | null; at: string; files: number; kind: string; deleted: boolean }> = {};
  const rows = await Promise.all(channelIds.map((id) => supabase.from("chat_messages").select("body, author, created_at, files, kind, deleted_at").eq("channel_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle()));
  rows.forEach((r, i) => {
    const d = r.data;
    if (d) out[channelIds[i]!] = { body: d.body as string, author: (d.author as string | null) ?? null, at: d.created_at as string, files: Array.isArray(d.files) ? d.files.length : 0, kind: d.kind as string, deleted: Boolean(d.deleted_at) };
  });
  return out;
}

/** The conversation open on screen right now (so alerts skip it). */
let openChat: string | null = null;
export const setOpenChat = (id: string | null) => {
  openChat = id;
};
export const isOpenChat = (id: string) => openChat === id;

const kinds = new Map<string, { dm: boolean; name: string }>();
/** Whether a conversation is a direct message, and its channel name (cached). */
export async function channelInfo(id: string) {
  const hit = kinds.get(id);
  if (hit) return hit;
  const { data } = await supabase.from("chat_channels").select("kind, name").eq("id", id).maybeSingle();
  const info = { dm: data?.kind === "dm", name: (data?.name as string | undefined) ?? "chat" };
  kinds.set(id, info);
  return info;
}

/* ── Presence and typing: one shared connection for the whole app ──
 * Supabase hands back the same channel for the same name, and it can't take
 * new listeners once joined, so every screen reads this one hub instead of
 * joining "chat-presence:<org>" itself. Same room as the console. */
type Hub = { key: string; ch: ReturnType<typeof supabase.channel>; online: Set<string>; typing: Map<string, Map<string, number>>; version: number; listeners: Set<() => void> };
// On globalThis, so a code reload in development reuses the joined channel instead of asking for it again.
const H = globalThis as unknown as { __snaglistPresence?: { hub: Hub | null } };
const P = (H.__snaglistPresence ??= { hub: null });
const EMPTY = new Set<string>();

function emit(h: Hub) {
  h.version++;
  h.listeners.forEach((l) => l());
}

function hubFor(orgId: string, me: string): Hub {
  const key = `${orgId}:${me}`;
  if (P.hub?.key === key) return P.hub;
  if (P.hub) void supabase.removeChannel(P.hub.ch);
  const ch = supabase.channel(`chat-presence:${orgId}`, { config: { presence: { key: me } } });
  const h: Hub = { key, ch, online: new Set(), typing: new Map(), version: 0, listeners: new Set() };
  ch.on("presence", { event: "sync" }, () => {
    h.online = new Set(Object.keys(ch.presenceState()));
    emit(h);
  })
    .on("broadcast", { event: "typing" }, ({ payload }) => {
      const { id, channel } = payload as { id: string; channel: string };
      if (id === me) return;
      const room = h.typing.get(channel) ?? new Map<string, number>();
      room.set(id, Date.now());
      h.typing.set(channel, room);
      emit(h);
    })
    .subscribe((s) => {
      if (s === "SUBSCRIBED") void ch.track({ at: Date.now() });
    });
  // Typing fades after four seconds of silence.
  setInterval(() => {
    let changed = false;
    for (const room of h.typing.values())
      for (const [id, at] of room)
        if (Date.now() - at > 4000) {
          room.delete(id);
          changed = true;
        }
    if (changed) emit(h);
  }, 1500);
  P.hub = h;
  return h;
}

/** Someone's message arrived: they've stopped typing there. */
export function stoppedTyping(channelId: string, who: string) {
  if (P.hub?.typing.get(channelId)?.delete(who)) emit(P.hub);
}

/** Who's online in the workspace, who's typing where, and a way to say you're typing. */
export function usePresence(orgId: string | undefined, me: string | undefined) {
  "use no memo"; // the hub changes in place, so React Compiler mustn't remember what it said last time
  const h = orgId && me ? hubFor(orgId, me) : null;
  useSyncExternalStore(
    useCallback(
      (cb: () => void) => {
        if (!h) return () => {};
        h.listeners.add(cb);
        return () => h.listeners.delete(cb);
      },
      [h],
    ),
    () => h?.version ?? 0,
  );
  return {
    online: h?.online ?? EMPTY,
    typingIn: (channelId: string) => [...(h?.typing.get(channelId)?.keys() ?? [])],
    sendTyping: (channelId: string) => void h?.ch.send({ type: "broadcast", event: "typing", payload: { id: me, channel: channelId } }),
  };
}

/** Saves a chat photo to the phone's gallery (asks once for permission to add photos). Returns an error, or null. */
export async function saveToGallery(url: string, name?: string): Promise<string | null> {
  try {
    const perm = await MediaLibrary.requestPermissionsAsync(true, ["photo"]);
    if (!perm.granted) return "Photo access is off for Snaglist in Android settings.";
    const ext = (name?.match(/\.(\w{3,4})$/)?.[1] ?? "jpg").toLowerCase();
    const file = await File.downloadFileAsync(url, new File(Paths.cache, `snaglist-${Date.now().toString(36)}.${ext}`), { idempotent: true });
    await MediaLibrary.Asset.create(file.uri);
    return null;
  } catch {
    return "Couldn't save that photo. Check your signal and try again.";
  }
}
