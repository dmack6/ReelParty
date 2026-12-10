import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import { body, handler, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { requireMember } from "@/lib/auth/session";
import { describeDuplicate, prepareLink } from "@/lib/reels/prepare";

const Input = z.object({ text: z.string().max(2000) });

/**
 * Instant preview while the user is still on the add sheet: validates and
 * canonicalizes the link and says whether it's already in. Writes nothing.
 * Rate-limited because "is this in the vault?" is a tiny spoiler oracle.
 */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const me = await requireMember(req, party);
  await limit(`resolve:m:${me.id}`, 600, 60);
  const { text } = await body(req, Input);

  const link = await prepareLink(text);
  let duplicate = null;
  const q = db().from("reels").select("id, member_id").eq("season_id", season.id);
  const hit = must(
    await (link.shortcode ? q.eq("shortcode", link.shortcode) : q.is("shortcode", null).eq("share_id", link.shareId!)).maybeSingle<{
      id: string;
      member_id: string;
    }>(),
  );
  if (hit) duplicate = await describeDuplicate(season, me, hit.id, hit.member_id);

  return ok({
    canonicalUrl: link.canonicalUrl,
    shortcode: link.shortcode,
    kind: link.kind,
    resolved: link.resolved,
    // Only your own link's embed is previewable; it's the one you just pasted.
    embedUrl: link.shortcode ? `${link.canonicalUrl}embed/` : null,
    duplicate,
  });
});
