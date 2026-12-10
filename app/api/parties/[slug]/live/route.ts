import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/server";
import { body, handler, HttpError, ok, UUID_RE, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { requireMember } from "@/lib/auth/session";
import { getWatchRow, liveState } from "@/lib/watch/state";

/** Guest phone state: what's playing (position, vibe) and who dropped it, once revealed. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const me = await requireMember(req, party);
  return ok(await liveState(party, season, me));
});

const Vote = z.object({ reelId: z.string().regex(UUID_RE), on: z.boolean() });

/** Upvote the Reel that's playing. Only the current one, so nobody votes on what they haven't seen. */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const me = await requireMember(req, party);
  await limit(`vote:m:${me.id}`, 60, 30, { failOpen: true });
  const { reelId, on } = await body(req, Vote);
  const row = await getWatchRow(season.id);
  if (season.status !== "watching" || row.queue[row.cursor] !== reelId) {
    throw new HttpError(409, "moved_on", "Too slow. It's on the next one.");
  }
  if (on) await db().from("reel_votes").upsert({ reel_id: reelId, voter_key: me.id }, { ignoreDuplicates: true });
  else await db().from("reel_votes").delete().eq("reel_id", reelId).eq("voter_key", me.id);
  return ok(await liveState(party, season, me));
});
