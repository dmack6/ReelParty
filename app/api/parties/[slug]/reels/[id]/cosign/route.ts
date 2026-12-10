import type { NextRequest } from "next/server";
import { db, must } from "@/lib/db/server";
import { handler, HttpError, ok, UUID_RE, type ReelCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { requireMember } from "@/lib/auth/session";

async function target(req: NextRequest, ctx: ReelCtx) {
  const { slug, id } = await ctx.params;
  if (!UUID_RE.test(id)) throw new HttpError(404, "not_found", "No such drop.");
  const { party, season } = await loadParty(slug);
  const me = await requireMember(req, party);
  await limit(`cosign:m:${me.id}`, 600, 60, { failOpen: true });
  const reel = must(
    await db().from("reels").select("id, member_id").eq("id", id).eq("season_id", season.id).maybeSingle<{ id: string; member_id: string }>(),
  );
  if (!reel) throw new HttpError(404, "not_found", "No such drop.");
  if (reel.member_id === me.id) throw new HttpError(400, "own_reel", "Co-signing your own drop is a bit much.");
  return { reel, me, season };
}

/** "+1": you tried to drop the same Reel. Counts toward the vault without duplicating it. */
export const POST = handler(async (req: NextRequest, ctx: ReelCtx) => {
  const { reel, me, season } = await target(req, ctx);
  const ins = await db().from("reel_cosigns").insert({ reel_id: reel.id, member_id: me.id });
  if (ins.error && ins.error.code !== "23505") must(ins);
  if (!ins.error) {
    await db().from("activity_events").insert({ season_id: season.id, member_id: me.id, kind: "cosigned", reel_id: reel.id });
  }
  return ok({ cosigned: true });
});

export const DELETE = handler(async (req: NextRequest, ctx: ReelCtx) => {
  const { reel, me } = await target(req, ctx);
  must(await db().from("reel_cosigns").delete().eq("reel_id", reel.id).eq("member_id", me.id));
  await db().from("activity_events").delete().eq("reel_id", reel.id).eq("member_id", me.id).eq("kind", "cosigned");
  return ok({ cosigned: false });
});
