import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, clientIp, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { newShortCode, newToken, normalizeShortCode, sha256 } from "@/lib/auth/crypto";
import { getHost, hostCookie, requireHost, setSessionCookie } from "@/lib/auth/session";

/*
 * Pair a TV without typing the host link on a TV remote.
 *  PUT   (TV)            → creates a pending screen session, returns { code, token }.
 *                          The TV keeps the token; it's useless until approved.
 *  POST  (host phone)    { code } → activates that screen session.
 *  GET   (TV, polling)   → { paired } using its token; sets the cookie once paired.
 */

const TTL_MS = 10 * 60_000;
const codeHash = (partyId: string, code: string) => bytea(sha256(`screen:${partyId}:${normalizeShortCode(code)}`));

export const PUT = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await limit(`screencode:ip:${clientIp(req)}`, 3600, 20);

  const token = newToken();
  const session = must(
    await db()
      .from("host_sessions")
      .insert({ party_id: party.id, scope: "screen", token_hash: bytea(sha256(token)), label: "TV (pending)", revoked_at: new Date().toISOString() })
      .select("id")
      .single<{ id: string }>(),
  );
  const code = newShortCode();
  must(
    await db().from("access_codes").insert({
      code_hash: codeHash(party.id, code),
      party_id: party.id,
      scope: "screen_pair",
      host_session_id: session.id,
      expires_at: new Date(Date.now() + TTL_MS).toISOString(),
    }),
  );
  return ok({ code, token, expiresInSeconds: TTL_MS / 1000 }, { status: 201 });
});

const Approve = z.object({ code: z.string().max(12), label: z.string().max(40).optional() });

export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await requireHost(req, party);
  await limit(`screenapprove:p:${party.id}`, 900, 20);
  const { code } = await body(req, Approve);

  const used = must(
    await db()
      .from("access_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("code_hash", codeHash(party.id, code))
      .eq("scope", "screen_pair")
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("host_session_id"),
  ) as { host_session_id: string | null }[];
  const sid = used[0]?.host_session_id;
  if (!sid) throw new HttpError(404, "bad_code", "That code didn't match a screen. Check the TV.");
  must(await db().from("host_sessions").update({ revoked_at: null, label: "TV" }).eq("id", sid).eq("party_id", party.id));
  return ok({ paired: true });
});

export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await limit(`screenpoll:ip:${clientIp(req)}`, 60, 40, { failOpen: true });
  const token = req.headers.get("x-rp-host") ?? "";
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) throw new HttpError(400, "invalid", "Missing screen token.");
  const h = await getHost(req, party);
  if (!h) return ok({ paired: false });
  const res = NextResponse.json({ paired: true, scope: h.scope });
  setSessionCookie(res, hostCookie(party.id), token);
  return res;
});
