import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import type { ReelRow } from "@/lib/db/types";
import { body, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty, vaultIsOpenToAll } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { getHost, getMember, requireMember } from "@/lib/auth/session";
import { describeDuplicate, prepareLink } from "@/lib/reels/prepare";
import { cleanExtras, ReelExtras } from "@/lib/reels/input";
import { refreshReel } from "@/lib/instagram/refresh";
import { toOwnReel } from "@/lib/vault/dto";
import { cleanText } from "@/lib/sanitize";

const SubmitInput = ReelExtras.extend({ text: z.string().max(2000) });

type SubmitStatus = "created" | "duplicate" | "limit_total" | "limit_day" | "season_closed" | "forbidden";

/** Drop a Reel. Never blocked by Instagram being slow: metadata is fetched after the response. */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const me = await requireMember(req, party);
  await limit(`submit:m:${me.id}`, 600, 20, { failOpen: true, message: "That's 20 in ten minutes. Pace yourself." });

  const input = await body(req, SubmitInput);
  const extras = cleanExtras(input);
  const link = await prepareLink(input.text);

  const rows = must(
    await db().rpc("rp_submit_reel", {
      p_season_id: season.id,
      p_member_id: me.id,
      p_shortcode: link.shortcode,
      p_share_id: link.shareId,
      p_kind: link.kind,
      p_canonical_url: link.canonicalUrl,
      p_raw_input: cleanText(input.text, 2000) ?? link.canonicalUrl,
      p_vibe: extras.vibe,
      p_note: extras.note,
      p_dedicated_to: extras.dedicatedTo,
      p_dedication_text: extras.dedicationText,
    }),
  ) as { status: SubmitStatus; reel_id: string | null; owner_member_id: string | null }[];
  const result = rows[0];
  if (!result) throw new Error("rp_submit_reel returned nothing");

  switch (result.status) {
    case "created": {
      const reel = must(await db().from("reels").select("*").eq("id", result.reel_id!).single<ReelRow>());
      after(() => refreshReel(reel));
      return ok({ status: "created", reel: toOwnReel(reel) }, { status: 201 });
    }
    case "duplicate":
      return ok(
        { status: "duplicate", duplicate: await describeDuplicate(season, me, result.reel_id!, result.owner_member_id!) },
        { status: 200 },
      );
    case "limit_total":
      throw new HttpError(409, "limit_total", `You've hit the cap of ${season.max_per_member}. Delete one to swap it out.`);
    case "limit_day":
      throw new HttpError(409, "limit_day", `That's ${season.max_per_day} today. Come back tomorrow.`);
    case "season_closed":
      throw new HttpError(409, "season_closed", "The vault's closed for this round.");
    default:
      throw new HttpError(403, "forbidden", "You're not in this party.");
  }
});

/**
 * Your drops. Everyone else's only when the vault is open to all
 * (vault mode off, or after the party). The host gets no special view: hosts play too.
 */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const [me, host] = await Promise.all([getMember(req, party), getHost(req, party)]);
  if (!me && !host) throw new HttpError(401, "not_member", "Join the party first.");

  const scope = req.nextUrl.searchParams.get("scope") === "all" ? "all" : "mine";
  if (scope === "all" && !vaultIsOpenToAll(season)) {
    throw new HttpError(403, "vault_locked", "Vault's locked. No peeking.");
  }
  if (scope === "mine" && !me) return ok({ reels: [] });

  let q = db().from("reels").select("*").eq("season_id", season.id);
  if (scope === "mine") q = q.eq("member_id", me!.id);
  const reels = must(await q.order("submitted_at", { ascending: false }).returns<ReelRow[]>());
  return ok({ scope, reels: reels.map((r) => toOwnReel(r)) });
});
