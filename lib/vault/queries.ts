import "server-only";
import { db, must } from "@/lib/db/server";
import type { ActivityRow, MemberRow, PartyRow, ReelRow, SeasonRow } from "@/lib/db/types";
import { vaultIsOpenToAll } from "@/lib/party";
import { buildDashboard, type LockedReelFacts, type VaultDashboard } from "@/lib/vault/dto";

export async function listMembers(partyId: string): Promise<MemberRow[]> {
  return must(
    await db().from("members").select("*").eq("party_id", partyId).order("created_at", { ascending: true }).returns<MemberRow[]>(),
  );
}

async function cosignCounts(reelIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!reelIds.length) return out;
  const rows = must(
    await db().from("reel_cosigns").select("reel_id").in("reel_id", reelIds).returns<{ reel_id: string }[]>(),
  );
  for (const r of rows) out.set(r.reel_id, (out.get(r.reel_id) ?? 0) + 1);
  return out;
}

export async function getDashboard(args: {
  party: PartyRow;
  season: SeasonRow;
  me: MemberRow | null;
  isHost: boolean;
}): Promise<VaultDashboard> {
  const { party, season, me } = args;
  const open = vaultIsOpenToAll(season);

  const [members, facts, mine, activity, openReels] = await Promise.all([
    listMembers(party.id),
    // Non-spoiler facts only. Do NOT widen this select.
    db()
      .from("reels")
      .select("member_id, vibe, submitted_at")
      .eq("season_id", season.id)
      .returns<LockedReelFacts[]>()
      .then(must),
    me
      ? db()
          .from("reels")
          .select("*")
          .eq("season_id", season.id)
          .eq("member_id", me.id)
          .order("submitted_at", { ascending: false })
          .returns<ReelRow[]>()
          .then(must)
      : Promise.resolve([] as ReelRow[]),
    db()
      .from("activity_events")
      .select("id, season_id, member_id, kind, vibe, created_at")
      .eq("season_id", season.id)
      .order("created_at", { ascending: false })
      .limit(30)
      .returns<ActivityRow[]>()
      .then(must),
    open
      ? db()
          .from("reels")
          .select("*")
          .eq("season_id", season.id)
          .order("submitted_at", { ascending: true })
          .returns<ReelRow[]>()
          .then(must)
      : Promise.resolve(undefined),
  ]);

  const ids = (openReels ?? mine).map((r) => r.id);
  const counts = await cosignCounts(ids);

  return buildDashboard({
    party,
    season,
    me,
    isHost: args.isHost,
    members,
    facts,
    mine,
    cosignCounts: counts,
    activity,
    openReels,
  });
}
