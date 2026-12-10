import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import { body, handler, HttpError, ok, UUID_RE, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { getHost } from "@/lib/auth/session";

const EMOJI = ["💀", "😭", "🔥", "🚩", "🤯"] as const;
const Input = z.object({
  batches: z
    .array(z.object({ reelId: z.string().regex(UUID_RE), counts: z.record(z.enum(EMOJI), z.number().int().min(0).max(500)) }))
    .max(20),
});

/** The TV counts reactions as they float by and flushes them here every ~10 seconds. */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  if (!(await getHost(req, party))) throw new HttpError(403, "not_host", "Only the TV saves reactions.");
  const { batches } = await body(req, Input);

  const ids = [...new Set(batches.map((b) => b.reelId))];
  if (!ids.length) return ok({ saved: 0 });
  const valid = new Set(
    (must(await db().from("reels").select("id").eq("season_id", season.id).in("id", ids)) as { id: string }[]).map((r) => r.id),
  );
  let saved = 0;
  for (const b of batches) {
    if (!valid.has(b.reelId)) continue;
    for (const [emoji, n] of Object.entries(b.counts)) {
      if (!n) continue;
      must(await db().rpc("rp_add_reactions", { p_reel_id: b.reelId, p_emoji: emoji, p_n: n }));
      saved += n;
    }
  }
  return ok({ saved });
});
