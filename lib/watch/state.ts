import "server-only";
import { db, must } from "@/lib/db/server";
import type { MemberRow, PartyRow, ReelRow, SeasonRow, Vibe } from "@/lib/db/types";
import { syncQueue, type QueueItem, type QueueMode } from "@/lib/queue/build";
import { topics } from "@/lib/realtime/server";
import { toMemberPublic, type MemberPublic } from "@/lib/vault/dto";

export interface WatchRow {
  season_id: string;
  queue_mode: QueueMode;
  hide_risky: boolean;
  unwatched_only: boolean;
  mystery_mode: boolean;
  shuffle_seed: number;
  queue: string[];
  cursor: number;
  revealed: boolean;
  qr_visible: boolean;
  night: number;
  version: number;
  started_at: string | null;
}

/** A reel as the TV sees it. Only ever sent to host / paired-screen sessions during watch night. */
export interface TvReel {
  id: string;
  url: string;
  embedUrl: string | null;
  shortcode: string | null;
  kind: ReelRow["kind"];
  vibe: Vibe | null;
  note: string | null;
  dedication: string | null;
  by: MemberPublic | null;
  health: ReelRow["health"];
  creatorHandle: string | null;
  caption: string | null;
  starred: boolean;
  watched: boolean;
  cosigners: MemberPublic[];
}

export interface TvState {
  status: SeasonRow["status"];
  meetupAt: string | null;
  version: number;
  settings: { queueMode: QueueMode; hideRisky: boolean; unwatchedOnly: boolean; mystery: boolean; qr: boolean };
  index: number; // cursor; === total means "end of the vault"
  total: number;
  night: number;
  revealed: boolean;
  current: TvReel | null;
  next: TvReel | null;
  upcomingCount: number;
  totalInVault: number;
  channels: { ctl: string; fx: string };
}

export async function getWatchRow(seasonId: string): Promise<WatchRow> {
  const row = must(await db().from("watch_sessions").select("*").eq("season_id", seasonId).maybeSingle<WatchRow>());
  if (row) return row;
  // Seasons created before watch_sessions existed, or a manual DB edit: create lazily.
  return must(await db().from("watch_sessions").insert({ season_id: seasonId }).select("*").single<WatchRow>());
}

export async function seasonReels(seasonId: string): Promise<ReelRow[]> {
  return must(await db().from("reels").select("*").eq("season_id", seasonId).returns<ReelRow[]>());
}

export const asQueueItems = (reels: ReelRow[]): QueueItem[] =>
  reels.map((r) => ({ id: r.id, member_id: r.member_id, vibe: r.vibe, submitted_at: r.submitted_at, is_risky: r.is_risky, watched_at: r.watched_at }));

/** Bring the stored queue in line with deletions and late drops. Writes only if something changed. */
export async function syncedRow(row: WatchRow, reels: ReelRow[]): Promise<WatchRow> {
  if (!row.started_at) return row;
  const s = syncQueue(row.queue, row.cursor, asQueueItems(reels), { hideRisky: row.hide_risky });
  if (!s.changed) return row;
  const updated = must(
    await db()
      .from("watch_sessions")
      .update({ queue: s.queue, cursor: s.cursor })
      .eq("season_id", row.season_id)
      .eq("version", row.version)
      .select("*")
      .maybeSingle<WatchRow>(),
  );
  return updated ?? row; // lost a race: the other writer's row is fine to serve next time
}

function toTvReel(r: ReelRow, members: Map<string, MemberRow>, cosigners: string[]): TvReel {
  const ded = r.dedicated_to_member_id ? members.get(r.dedicated_to_member_id)?.display_name ?? null : r.dedication_text;
  const by = members.get(r.member_id);
  return {
    id: r.id,
    url: r.canonical_url,
    embedUrl: r.shortcode ? `${r.canonical_url}embed/` : null,
    shortcode: r.shortcode,
    kind: r.kind,
    vibe: r.vibe,
    note: r.note,
    dedication: ded,
    by: by ? toMemberPublic(by) : null,
    health: r.health,
    creatorHandle: r.creator_handle,
    caption: r.caption_snippet,
    starred: Boolean(r.starred_at),
    watched: Boolean(r.watched_at),
    cosigners: cosigners.map((id) => members.get(id)).filter((m): m is MemberRow => Boolean(m)).map(toMemberPublic),
  };
}

export async function tvState(party: PartyRow, season: SeasonRow): Promise<TvState> {
  const [row0, reels, members] = await Promise.all([
    getWatchRow(season.id),
    seasonReels(season.id),
    db().from("members").select("*").eq("party_id", party.id).returns<MemberRow[]>().then(must),
  ]);
  const row = await syncedRow(row0, reels);
  const byId = new Map(reels.map((r) => [r.id, r]));
  const mById = new Map(members.map((m) => [m.id, m]));
  const curId = row.queue[row.cursor];
  const nextId = row.queue[row.cursor + 1];
  const ids = [curId, nextId].filter((x): x is string => Boolean(x));
  const cos = ids.length
    ? must(await db().from("reel_cosigns").select("reel_id, member_id").in("reel_id", ids).returns<{ reel_id: string; member_id: string }[]>())
    : [];
  const cosFor = (id: string) => cos.filter((c) => c.reel_id === id).map((c) => c.member_id);
  const reel = (id: string | undefined) => {
    const r = id ? byId.get(id) : undefined;
    return r ? toTvReel(r, mById, cosFor(r.id)) : null;
  };

  return {
    status: season.status,
    meetupAt: season.meetup_at,
    version: row.version,
    settings: { queueMode: row.queue_mode, hideRisky: row.hide_risky, unwatchedOnly: row.unwatched_only, mystery: row.mystery_mode, qr: row.qr_visible },
    index: row.cursor,
    total: row.queue.length,
    night: row.night,
    revealed: row.revealed,
    current: reel(curId),
    next: reel(nextId),
    upcomingCount: Math.max(0, row.queue.length - row.cursor - 1),
    totalInVault: reels.length,
    channels: topics(season),
  };
}

/** What a guest's phone (/live) may know: position, vibe, and the submitter only once revealed. */
export interface LiveState {
  status: SeasonRow["status"];
  version: number;
  index: number;
  total: number;
  reelId: string | null;
  vibe: Vibe | null;
  by: MemberPublic | null;
  revealed: boolean;
  mystery: boolean;
  voted: boolean;
  votes: number;
  channels: { ctl: string; fx: string };
}

export async function liveState(party: PartyRow, season: SeasonRow, me: MemberRow): Promise<LiveState> {
  const row = await getWatchRow(season.id);
  const curId = season.status === "watching" ? row.queue[row.cursor] : undefined;
  let vibe: Vibe | null = null;
  let by: MemberPublic | null = null;
  let voted = false;
  let votes = 0;
  if (curId) {
    const [r, v] = await Promise.all([
      db().from("reels").select("member_id, vibe").eq("id", curId).maybeSingle<{ member_id: string; vibe: Vibe | null }>().then(must),
      db().from("reel_votes").select("voter_key").eq("reel_id", curId).returns<{ voter_key: string }[]>().then(must),
    ]);
    vibe = r?.vibe ?? null;
    votes = v.length;
    voted = v.some((x) => x.voter_key === me.id);
    if (r && (row.revealed || !row.mystery_mode)) {
      const m = must(await db().from("members").select("*").eq("id", r.member_id).maybeSingle<MemberRow>());
      by = m ? toMemberPublic(m) : null;
    }
  }
  return {
    status: season.status,
    version: row.version,
    index: row.cursor,
    total: row.queue.length,
    reelId: curId ?? null,
    vibe,
    by,
    revealed: row.revealed,
    mystery: row.mystery_mode,
    voted,
    votes,
    channels: topics(season),
  };
}
