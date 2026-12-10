import "server-only";
import { db, must } from "@/lib/db/server";
import type { MemberRow, PartyRow, ReelRow, SeasonRow, Vibe } from "@/lib/db/types";
import { toMemberPublic, type MemberPublic } from "@/lib/vault/dto";

export interface RecapReel {
  id: string;
  url: string;
  shortcode: string | null;
  vibe: Vibe | null;
  note: string | null;
  by: MemberPublic | null;
  reactions: number;
  topEmoji: string | null;
  votes: number;
  starred: boolean;
  watched: boolean;
}

export interface Recap {
  party: { name: string; emoji: string };
  season: { number: number; title: string | null; status: SeasonRow["status"]; meetupAt: string | null };
  totals: { reels: number; watched: number; reactions: number; droppers: number; members: number };
  topContributor: { member: MemberPublic; count: number } | null;
  mostReacted: RecapReel | null;
  mostUpvoted: RecapReel | null;
  hallOfFame: RecapReel[];
  vibes: Partial<Record<Vibe, number>>;
  perMember: { member: MemberPublic; drops: number; reactionsEarned: number; starred: number }[];
  reels: RecapReel[];
  seasons: { number: number; status: SeasonRow["status"] }[];
}

/** Everything that happened in one season. Only served once a season is over (or vault mode is off). */
export async function buildRecap(party: PartyRow, season: SeasonRow): Promise<Recap> {
  const [reels, members, allSeasons] = await Promise.all([
    db().from("reels").select("*").eq("season_id", season.id).order("submitted_at").returns<ReelRow[]>().then(must),
    db().from("members").select("*").eq("party_id", party.id).returns<MemberRow[]>().then(must),
    db().from("seasons").select("number, status").eq("party_id", party.id).order("number").returns<{ number: number; status: SeasonRow["status"] }[]>().then(must),
  ]);
  const ids = reels.map((r) => r.id);
  const [reactions, votes] = ids.length
    ? await Promise.all([
        db().from("reel_reactions").select("reel_id, emoji, count").in("reel_id", ids).returns<{ reel_id: string; emoji: string; count: number }[]>().then(must),
        db().from("reel_votes").select("reel_id").in("reel_id", ids).returns<{ reel_id: string }[]>().then(must),
      ])
    : [[], []];

  const mById = new Map(members.map((m) => [m.id, toMemberPublic(m)]));
  const rx = new Map<string, { total: number; top: string | null; topN: number }>();
  for (const r of reactions) {
    const e = rx.get(r.reel_id) ?? { total: 0, top: null, topN: 0 };
    e.total += r.count;
    if (r.count > e.topN) [e.top, e.topN] = [r.emoji, r.count];
    rx.set(r.reel_id, e);
  }
  const vc = new Map<string, number>();
  for (const v of votes) vc.set(v.reel_id, (vc.get(v.reel_id) ?? 0) + 1);

  const out: RecapReel[] = reels.map((r) => ({
    id: r.id,
    url: r.canonical_url,
    shortcode: r.shortcode,
    vibe: r.vibe,
    note: r.note,
    by: mById.get(r.member_id) ?? null,
    reactions: rx.get(r.id)?.total ?? 0,
    topEmoji: rx.get(r.id)?.top ?? null,
    votes: vc.get(r.id) ?? 0,
    starred: Boolean(r.starred_at),
    watched: Boolean(r.watched_at),
  }));

  const best = (key: "reactions" | "votes") => {
    const top = [...out].sort((a, b) => b[key] - a[key])[0];
    return top && top[key] > 0 ? top : null;
  };

  const per = new Map<string, { drops: number; reactionsEarned: number; starred: number }>();
  for (const r of out) {
    if (!r.by) continue;
    const p = per.get(r.by.id) ?? { drops: 0, reactionsEarned: 0, starred: 0 };
    p.drops++;
    p.reactionsEarned += r.reactions;
    if (r.starred) p.starred++;
    per.set(r.by.id, p);
  }
  const perMember = [...per.entries()]
    .map(([id, p]) => ({ member: mById.get(id)!, ...p }))
    .filter((x) => x.member)
    .sort((a, b) => b.drops - a.drops || b.reactionsEarned - a.reactionsEarned);

  const vibes: Partial<Record<Vibe, number>> = {};
  for (const r of out) if (r.vibe) vibes[r.vibe] = (vibes[r.vibe] ?? 0) + 1;

  return {
    party: { name: party.name, emoji: party.cover_emoji },
    season: { number: season.number, title: season.title, status: season.status, meetupAt: season.meetup_at },
    totals: {
      reels: out.length,
      watched: out.filter((r) => r.watched).length,
      reactions: out.reduce((n, r) => n + r.reactions, 0),
      droppers: perMember.length,
      members: members.length,
    },
    topContributor: perMember[0] ? { member: perMember[0].member, count: perMember[0].drops } : null,
    mostReacted: best("reactions"),
    mostUpvoted: best("votes"),
    hallOfFame: out.filter((r) => r.starred),
    vibes,
    perMember,
    reels: out,
    seasons: allSeasons,
  };
}
