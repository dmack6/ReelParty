import type { NextRequest } from "next/server";
import { db, must } from "@/lib/db/server";
import type { ReelRow } from "@/lib/db/types";
import { body, handler, HttpError, ok, UUID_RE, type ReelCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireMember } from "@/lib/auth/session";
import { cleanExtras, ReelExtras } from "@/lib/reels/input";
import { toOwnReel } from "@/lib/vault/dto";

async function ownReel(req: NextRequest, ctx: ReelCtx) {
  const { slug, id } = await ctx.params;
  if (!UUID_RE.test(id)) throw new HttpError(404, "not_found", "No such drop.");
  const { party, season } = await loadParty(slug);
  const me = await requireMember(req, party);
  const reel = must(
    await db().from("reels").select("*").eq("id", id).eq("season_id", season.id).maybeSingle<ReelRow>(),
  );
  // Same 404 whether it doesn't exist or isn't yours: no confirming other people's drops.
  if (!reel || reel.member_id !== me.id) throw new HttpError(404, "not_found", "No such drop.");
  if (season.status !== "collecting") throw new HttpError(409, "season_closed", "Too late to change it now.");
  return { reel, season, party, me };
}

/** Edit vibe / note / dedication on your own drop. Only fields that are sent change. */
export const PATCH = handler(async (req: NextRequest, ctx: ReelCtx) => {
  const { reel, party } = await ownReel(req, ctx);
  const input = await body(req, ReelExtras.partial());
  const clean = cleanExtras(input);

  const patch: Partial<ReelRow> = {};
  if ("vibe" in input) {
    if (clean.vibe === "risky" && !party.nsfw_enabled) throw new HttpError(400, "invalid", "This party doesn't do Risky.");
    patch.vibe = clean.vibe;
  }
  if ("note" in input) patch.note = clean.note;
  if ("dedicatedTo" in input || "dedicationText" in input) {
    if (clean.dedicatedTo) {
      const m = must(
        await db().from("members").select("id").eq("id", clean.dedicatedTo).eq("party_id", party.id).maybeSingle(),
      );
      if (!m) throw new HttpError(400, "invalid", "That person isn't in this party.");
    }
    patch.dedicated_to_member_id = clean.dedicatedTo;
    patch.dedication_text = clean.dedicationText;
  }
  if (!Object.keys(patch).length) return ok({ reel: toOwnReel(reel) });

  const updated = must(await db().from("reels").update(patch).eq("id", reel.id).select("*").single<ReelRow>());
  // Keep the spoiler-free feed's vibe in sync with the edit.
  if ("vibe" in patch) {
    await db().from("activity_events").update({ vibe: patch.vibe }).eq("reel_id", reel.id).eq("kind", "dropped");
  }
  return ok({ reel: toOwnReel(updated) });
});

/** Delete your own drop. Its activity row and co-signs go with it (FK cascade). */
export const DELETE = handler(async (req: NextRequest, ctx: ReelCtx) => {
  const { reel } = await ownReel(req, ctx);
  must(await db().from("reels").delete().eq("id", reel.id));
  return ok({ deleted: reel.id });
});
