import type { NextRequest } from "next/server";
import { handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { getHost, getMember } from "@/lib/auth/session";
import { getDashboard } from "@/lib/vault/queries";

/** The whole vault dashboard in one call: countdown, meter, leaderboard, feed, My Drops. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const [me, host] = await Promise.all([getMember(req, party), getHost(req, party)]);
  if (!me && !host) throw new HttpError(401, "not_member", "Join the party first.");
  const isHost = Boolean(host && host.scope !== "screen");
  return ok(await getDashboard({ party, season, me, isHost }));
});
