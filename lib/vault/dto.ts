// THE spoiler boundary. Every reel that leaves the server is shaped here.
//
//   OwnReel     — your own drops: everything.
//   OpenReel    — someone else's drop, ONLY when the vault is open to the requester.
//   (nothing)   — someone else's drop while the vault is locked. It exists only as
//                 counts, leaderboard numbers and spoiler-free activity rows.
//
// tests/dto.test.ts serializes a locked dashboard and fails if any URL,
// shortcode, note, caption or thumbnail of another member appears in it.

import type { ActivityRow, MemberRow, PartyRow, ReelRow, SeasonRow, Vibe } from "@/lib/db/types";
import { leaderboard, type LeaderRow } from "@/lib/vault/leaderboard";

export const AVG_REEL_SECONDS = 45;

export interface MemberPublic {
  id: string;
  name: string;
  emoji: string;
  color: string;
  isHost: boolean;
}

export interface OwnReel {
  id: string;
  url: string;
  shortcode: string | null;
  kind: ReelRow["kind"];
  vibe: Vibe | null;
  note: string | null;
  dedication: { memberId: string | null; text: string | null } | null;
  submittedAt: string;
  health: ReelRow["health"];
  creatorHandle: string | null;
  caption: string | null;
  cosigns: number;
}

export interface OpenReel extends OwnReel {
  by: MemberPublic | null;
}

export interface ActivityItem {
  memberId: string;
  kind: ActivityRow["kind"];
  vibe: Vibe | null;
  at: string;
}

export interface VaultDashboard {
  party: { slug: string; name: string; emoji: string; theme: string; timezone: string; nsfwEnabled: boolean };
  season: {
    number: number;
    title: string | null;
    status: SeasonRow["status"];
    meetupAt: string | null;
    vaultMode: boolean;
    locked: boolean;
    maxPerMember: number | null;
    maxPerDay: number | null;
  };
  me: MemberPublic | null;
  isHost: boolean;
  members: MemberPublic[];
  stats: { total: number; contributors: number; estMinutes: number; avgSeconds: number };
  vibes: Partial<Record<Vibe, number>>;
  leaderboard: LeaderRow[];
  activity: ActivityItem[];
  myDrops: OwnReel[];
  /** Only present when the vault is open to everyone (vault mode off, or after the party). */
  allReels?: OpenReel[];
}

export const toMemberPublic = (m: MemberRow): MemberPublic => ({
  id: m.id,
  name: m.display_name,
  emoji: m.avatar_emoji,
  color: m.avatar_color,
  isHost: m.is_host,
});

export function toOwnReel(r: ReelRow, cosigns = 0): OwnReel {
  return {
    id: r.id,
    url: r.canonical_url,
    shortcode: r.shortcode,
    kind: r.kind,
    vibe: r.vibe,
    note: r.note,
    dedication:
      r.dedicated_to_member_id || r.dedication_text
        ? { memberId: r.dedicated_to_member_id, text: r.dedication_text }
        : null,
    submittedAt: r.submitted_at,
    health: r.health,
    creatorHandle: r.creator_handle,
    caption: r.caption_snippet,
    cosigns,
  };
}

/** The fields the dashboard query is allowed to pull for OTHER people's reels. */
export type LockedReelFacts = Pick<ReelRow, "member_id" | "vibe" | "submitted_at">;

export function buildDashboard(input: {
  party: PartyRow;
  season: SeasonRow;
  me: MemberRow | null;
  isHost: boolean;
  members: MemberRow[];
  /** Every reel in the season, reduced to non-spoiler facts. */
  facts: LockedReelFacts[];
  /** Full rows for the requester's own reels only. */
  mine: ReelRow[];
  cosignCounts: Map<string, number>;
  activity: ActivityRow[];
  /** Full rows for everyone, passed ONLY when the vault is open to all. */
  openReels?: ReelRow[];
}): VaultDashboard {
  const { party, season, me, members, facts } = input;
  const membersPublic = members.map(toMemberPublic);
  const byId = new Map(membersPublic.map((m) => [m.id, m]));

  const vibes: Partial<Record<Vibe, number>> = {};
  for (const f of facts) if (f.vibe) vibes[f.vibe] = (vibes[f.vibe] ?? 0) + 1;

  const contributors = new Set(facts.map((f) => f.member_id)).size;

  return {
    party: {
      slug: party.slug,
      name: party.name,
      emoji: party.cover_emoji,
      theme: party.theme,
      timezone: party.timezone,
      nsfwEnabled: party.nsfw_enabled,
    },
    season: {
      number: season.number,
      title: season.title,
      status: season.status,
      meetupAt: season.meetup_at,
      vaultMode: season.vault_mode,
      locked: !input.openReels,
      maxPerMember: season.max_per_member,
      maxPerDay: season.max_per_day,
    },
    me: me ? toMemberPublic(me) : null,
    isHost: input.isHost,
    members: membersPublic,
    stats: {
      total: facts.length,
      contributors,
      estMinutes: Math.round((facts.length * AVG_REEL_SECONDS) / 60),
      avgSeconds: AVG_REEL_SECONDS,
    },
    vibes,
    leaderboard: leaderboard(membersPublic, facts),
    activity: input.activity.map((a) => ({ memberId: a.member_id, kind: a.kind, vibe: a.vibe, at: a.created_at })),
    myDrops: input.mine.map((r) => toOwnReel(r, input.cosignCounts.get(r.id) ?? 0)),
    ...(input.openReels
      ? {
          allReels: input.openReels.map((r) => ({
            ...toOwnReel(r, input.cosignCounts.get(r.id) ?? 0),
            by: byId.get(r.member_id) ?? null,
          })),
        }
      : {}),
  };
}
