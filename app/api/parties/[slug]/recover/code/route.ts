import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, clientIp, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { newShortCode, normalizeShortCode, sha256 } from "@/lib/auth/crypto";
import { createMemberSession, deviceLabel, memberCookie, requireMember, setSessionCookie } from "@/lib/auth/session";
import { toMemberPublic } from "@/lib/vault/dto";
import type { MemberRow } from "@/lib/db/types";

const TTL_MS = 10 * 60_000;
// Codes are hashed with the party id so the same 6 characters mean nothing elsewhere.
const codeHash = (partyId: string, code: string) => bytea(sha256(`${partyId}:${normalizeShortCode(code)}`));

/**
 * Link a device.
 *  PUT  (on the phone that's already in)  → returns a 6-character code, valid 10 minutes.
 *  POST (on the new phone) { code }        → signs that phone in as the same person.
 */
export const PUT = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  const me = await requireMember(req, party);
  await limit(`linkcode:m:${me.id}`, 3600, 10);

  // One live code per member: issuing a new one kills the old one.
  await db().from("access_codes").delete().eq("member_id", me.id).eq("scope", "member_link").is("used_at", null);
  const code = newShortCode();
  must(
    await db().from("access_codes").insert({
      code_hash: codeHash(party.id, code),
      party_id: party.id,
      scope: "member_link",
      member_id: me.id,
      expires_at: new Date(Date.now() + TTL_MS).toISOString(),
    }),
  );
  return ok({ code, expiresInSeconds: TTL_MS / 1000 });
});

const Redeem = z.object({ code: z.string().max(12) });

export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await limit(`linkredeem:ip:${clientIp(req)}`, 900, 10, { message: "Too many tries. Wait 15 minutes." });
  const { code } = await body(req, Redeem);
  if (normalizeShortCode(code).length !== 6) throw new HttpError(400, "invalid", "Codes are 6 characters.");

  const row = must(
    await db()
      .from("access_codes")
      .select("code_hash, member_id, expires_at, used_at")
      .eq("code_hash", codeHash(party.id, code))
      .eq("scope", "member_link")
      .maybeSingle<{ code_hash: string; member_id: string; expires_at: string; used_at: string | null }>(),
  );
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    throw new HttpError(403, "bad_code", "That code didn't work. Get a fresh one from your other phone.");
  }
  // Single use, enforced in the UPDATE so two simultaneous redeems can't both win.
  const claimed = must(
    await db()
      .from("access_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("code_hash", row.code_hash)
      .is("used_at", null)
      .select("member_id"),
  ) as { member_id: string }[];
  if (!claimed.length) throw new HttpError(403, "bad_code", "That code was just used.");

  const member = must(await db().from("members").select("*").eq("id", row.member_id).single<MemberRow>());
  const token = await createMemberSession(member.id, deviceLabel(req));
  const res = NextResponse.json({ member: toMemberPublic(member), token });
  setSessionCookie(res, memberCookie(party.id), token);
  return res;
});
