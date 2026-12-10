import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import { body, handler, HttpError, UUID_RE, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { checkRoomPin } from "@/lib/auth/roomPin";
import { hashPin, matchesStored } from "@/lib/auth/crypto";
import { createMemberSession, deviceLabel, memberCookie, setSessionCookie } from "@/lib/auth/session";
import { toMemberPublic } from "@/lib/vault/dto";
import type { MemberRow } from "@/lib/db/types";

const Input = z.object({ memberId: z.string().regex(UUID_RE), pin: z.string().max(8), roomPin: z.string().nullish() });

/** "I've already joined" → pick your name → enter your personal PIN. */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  const input = await body(req, Input);
  await checkRoomPin(req, party, input.roomPin);
  // Per-member cap: someone can't sit and guess another person's PIN.
  await limit(`recoverpin:m:${input.memberId}`, 900, 5, { message: "Too many wrong PINs for this name. Wait 15 minutes." });

  const member = must(
    await db().from("members").select("*").eq("id", input.memberId).eq("party_id", party.id).maybeSingle<MemberRow>(),
  );
  if (!member || !member.recovery_pin_hash) {
    throw new HttpError(400, "no_pin", "No personal PIN on that name. Ask the host to let you back in.");
  }
  if (!matchesStored(hashPin(input.pin, member.id), member.recovery_pin_hash)) {
    throw new HttpError(403, "bad_pin", "Wrong PIN.");
  }
  const token = await createMemberSession(member.id, deviceLabel(req));
  const res = NextResponse.json({ member: toMemberPublic(member), token });
  setSessionCookie(res, memberCookie(party.id), token);
  return res;
});
