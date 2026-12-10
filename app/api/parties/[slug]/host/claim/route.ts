import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, clientIp, handler, HttpError, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { sha256 } from "@/lib/auth/crypto";
import { hostCookie, setSessionCookie } from "@/lib/auth/session";

const Input = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/) });

/**
 * The page reads ?host=TOKEN, posts it here, then wipes it from the address bar
 * with history.replaceState. From then on the host is recognized by cookie.
 */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await limit(`hostclaim:ip:${clientIp(req)}`, 900, 20, { failOpen: false });
  const { token } = await body(req, Input);

  const row = must(
    await db()
      .from("host_sessions")
      .select("id, scope, party_id")
      .eq("token_hash", bytea(sha256(token)))
      .is("revoked_at", null)
      .maybeSingle<{ id: string; scope: string; party_id: string }>(),
  );
  if (!row || row.party_id !== party.id || row.scope === "screen") {
    throw new HttpError(403, "bad_host_link", "That host link doesn't work anymore. Ask the host for a fresh one.");
  }

  const res = NextResponse.json({ ok: true, scope: row.scope });
  setSessionCookie(res, hostCookie(party.id), token);
  return res;
});
