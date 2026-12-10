import type { NextRequest } from "next/server";
import { db, must } from "@/lib/db/server";
import type { SeasonRow } from "@/lib/db/types";
import { handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { getHost, getMember } from "@/lib/auth/session";
import { buildRecap } from "@/lib/recap";

/**
 * Reel Wrapped. ?season=N for an older season. Opens once a season has ended
 * (or was archived), or any time when vault mode is off.
 */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season: active } = await loadParty(slug);
  const [me, host] = await Promise.all([getMember(req, party), getHost(req, party)]);
  if (!me && !host) throw new HttpError(401, "not_member", "Join the party first.");

  const n = Number(req.nextUrl.searchParams.get("season"));
  let season: SeasonRow = active;
  if (Number.isInteger(n) && n > 0 && n !== active.number) {
    const s = must(await db().from("seasons").select("*").eq("party_id", party.id).eq("number", n).maybeSingle<SeasonRow>());
    if (!s) throw new HttpError(404, "not_found", "No such season.");
    season = s;
  } else if (active.status === "collecting" || active.status === "watching") {
    // Nothing to recap in the active season yet: fall back to the latest finished one.
    const prev = must(
      await db()
        .from("seasons")
        .select("*")
        .eq("party_id", party.id)
        .in("status", ["ended", "archived"])
        .order("number", { ascending: false })
        .limit(1)
        .maybeSingle<SeasonRow>(),
    );
    if (prev && active.vault_mode) season = prev;
  }

  const open = season.status === "ended" || season.status === "archived" || !season.vault_mode;
  if (!open) throw new HttpError(403, "not_yet", "No recap until the party's over. Nice try.");
  return ok(await buildRecap(party, season));
});
