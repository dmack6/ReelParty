import type { NextRequest } from "next/server";
import { db, must } from "@/lib/db/server";
import type { HealthStatus, ReelRow } from "@/lib/db/types";
import { handler, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { requireHost } from "@/lib/auth/session";
import { refreshReel } from "@/lib/instagram/refresh";

export const maxDuration = 60;

const BATCH = 8;
const RECHECK_AFTER_MS = 60 * 60_000;

async function tally(seasonId: string) {
  const rows = must(await db().from("reels").select("health, health_checked_at").eq("season_id", seasonId)) as {
    health: HealthStatus;
    health_checked_at: string | null;
  }[];
  const counts: Record<HealthStatus, number> = { ok: 0, broken: 0, private: 0, unresolved: 0, unknown: 0 };
  const cutoff = Date.now() - RECHECK_AFTER_MS;
  let remaining = 0;
  for (const r of rows) {
    counts[r.health]++;
    if (!r.health_checked_at || new Date(r.health_checked_at).getTime() < cutoff) remaining++;
  }
  return { total: rows.length, counts, remaining };
}

/** Host: how healthy the vault is. Counts only: the host doesn't see which Reels. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireHost(req, party);
  return ok(await tally(season.id));
});

/**
 * Host: check the next batch of Reels that haven't been checked in the last hour.
 * The admin page calls this in a loop until `remaining` hits 0. Broken drops show
 * up on their owner's My drops with a "swap it" note; the host only sees counts.
 */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireHost(req, party);
  await limit(`health:p:${party.id}`, 60, 20, { message: "Give Instagram a minute to breathe." });

  const cutoff = new Date(Date.now() - RECHECK_AFTER_MS).toISOString();
  const batch = must(
    await db()
      .from("reels")
      .select("id, season_id, member_id, shortcode, share_id, canonical_url, submitted_at")
      .eq("season_id", season.id)
      .or(`health_checked_at.is.null,health_checked_at.lt.${cutoff}`)
      .order("health_checked_at", { ascending: true, nullsFirst: true })
      .limit(BATCH),
  ) as Pick<ReelRow, "id" | "season_id" | "member_id" | "shortcode" | "share_id" | "canonical_url" | "submitted_at">[];

  for (const r of batch) {
    await refreshReel(r);
    // Mark it attempted even when Instagram didn't answer, so the loop always moves forward.
    await db().from("reels").update({ health_checked_at: new Date().toISOString() }).eq("id", r.id);
    await new Promise((res) => setTimeout(res, 600));
  }
  return ok({ checked: batch.length, ...(await tally(season.id)) });
});
