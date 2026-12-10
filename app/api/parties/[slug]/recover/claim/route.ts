import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, clientIp, handler, HttpError, ok, UUID_RE, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { checkRoomPin } from "@/lib/auth/roomPin";
import { newToken, sha256 } from "@/lib/auth/crypto";
import { createMemberSession, deviceLabel, memberCookie, setSessionCookie } from "@/lib/auth/session";
import { toMemberPublic } from "@/lib/vault/dto";
import type { MemberRow } from "@/lib/db/types";

/*
 * Last-resort recovery: no old phone, no personal PIN.
 *  POST { memberId }        → creates a claim; returns a secret this browser polls with.
 *  GET  ?secret=...         → pending | denied | approved (approved signs you in, once).
 * The host approves from admin (POST /admin/claims).
 */

const Create = z.object({ memberId: z.string().regex(UUID_RE), roomPin: z.string().nullish() });

export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  const input = await body(req, Create);
  await checkRoomPin(req, party, input.roomPin);
  await limit(`claim:ip:${clientIp(req)}`, 3600, 5);

  const member = must(
    await db().from("members").select("id").eq("id", input.memberId).eq("party_id", party.id).maybeSingle(),
  );
  if (!member) throw new HttpError(404, "not_found", "No one by that name here.");

  // One open claim per member; a new request replaces the old one.
  await db().from("member_claims").delete().eq("member_id", input.memberId).eq("status", "pending");
  const secret = newToken();
  must(
    await db()
      .from("member_claims")
      .insert({ party_id: party.id, member_id: input.memberId, claim_secret_hash: bytea(sha256(secret)) }),
  );
  return ok({ secret, status: "pending", message: "Asked the host. Keep this page open." }, { status: 201 });
});

export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  const secret = req.nextUrl.searchParams.get("secret") ?? "";
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(secret)) throw new HttpError(400, "invalid", "Bad claim.");
  await limit(`claimpoll:ip:${clientIp(req)}`, 60, 30, { failOpen: true });

  const claim = must(
    await db()
      .from("member_claims")
      .select("id, member_id, status")
      .eq("claim_secret_hash", bytea(sha256(secret)))
      .eq("party_id", party.id)
      .maybeSingle<{ id: string; member_id: string; status: string }>(),
  );
  if (!claim) throw new HttpError(404, "not_found", "That request expired. Ask again.");
  if (claim.status !== "approved") return ok({ status: claim.status });

  // Approved: consume the claim (delete returns the row only to the first caller), then sign in.
  const consumed = must(await db().from("member_claims").delete().eq("id", claim.id).select("id")) as { id: string }[];
  if (!consumed.length) throw new HttpError(409, "used", "Already used. Check your other tab.");

  const member = must(await db().from("members").select("*").eq("id", claim.member_id).single<MemberRow>());
  const token = await createMemberSession(member.id, deviceLabel(req));
  const res = NextResponse.json({ status: "approved", member: toMemberPublic(member), token });
  setSessionCookie(res, memberCookie(party.id), token);
  return res;
});
