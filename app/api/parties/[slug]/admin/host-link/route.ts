import { NextResponse, type NextRequest } from "next/server";
import { bytea, db, must } from "@/lib/db/server";
import { handler, origin, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireHost, hostCookie, setSessionCookie } from "@/lib/auth/session";
import { newToken, sha256 } from "@/lib/auth/crypto";

/**
 * Rotate the host link (it leaked into the group chat, etc.). The old link and
 * every other host device stop working; paired TVs too. This device gets the new one.
 */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await requireHost(req, party);

  const now = new Date().toISOString();
  must(await db().from("host_sessions").update({ revoked_at: now }).eq("party_id", party.id).is("revoked_at", null));
  const token = newToken();
  must(await db().from("host_sessions").insert({ party_id: party.id, scope: "master", token_hash: bytea(sha256(token)), label: "Host link" }));

  const res = NextResponse.json({ hostToken: token, hostUrl: `${origin(req)}/p/${party.slug}?host=${token}` });
  setSessionCookie(res, hostCookie(party.id), token);
  return res;
});
