import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, clientIp, handler, HttpError, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { cleanText, isHexColor, isPin, isSingleEmoji } from "@/lib/sanitize";
import { checkRoomPin } from "@/lib/auth/roomPin";
import { hashPin } from "@/lib/auth/crypto";
import { createMemberSession, deviceLabel, getMember, memberCookie, setSessionCookie } from "@/lib/auth/session";
import { toMemberPublic } from "@/lib/vault/dto";
import type { MemberRow } from "@/lib/db/types";

const Input = z.object({
  displayName: z.string().max(100),
  emoji: z.string().max(16),
  color: z.string().max(7),
  roomPin: z.string().nullish(),
  recoveryPin: z.string().nullish(),
});

export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);

  const existing = await getMember(req, party);
  if (existing) throw new HttpError(409, "already_member", `You're already in as ${existing.display_name}.`);

  await limit(`join:ip:${clientIp(req)}`, 3600, 20);
  const input = await body(req, Input);
  await checkRoomPin(req, party, input.roomPin);

  const name = cleanText(input.displayName, 24);
  if (!name) throw new HttpError(400, "invalid", "You need a name.");
  if (!isSingleEmoji(input.emoji)) throw new HttpError(400, "invalid", "Pick one emoji.");
  if (!isHexColor(input.color)) throw new HttpError(400, "invalid", "Pick a color.");
  if (input.recoveryPin && !isPin(input.recoveryPin)) throw new HttpError(400, "invalid", "Personal PIN is 4 digits.");

  const ins = await db()
    .from("members")
    .insert({ party_id: party.id, display_name: name, avatar_emoji: input.emoji, avatar_color: input.color.toLowerCase() })
    .select("*")
    .single<MemberRow>();
  if (ins.error?.code === "23505") {
    throw new HttpError(409, "name_taken", `Someone's already "${name}". If that's you, tap "I've already joined".`);
  }
  const member = must(ins);

  if (input.recoveryPin) {
    must(await db().from("members").update({ recovery_pin_hash: bytea(hashPin(input.recoveryPin, member.id)) }).eq("id", member.id));
  }
  must(await db().from("activity_events").insert({ season_id: season.id, member_id: member.id, kind: "joined" }));

  const token = await createMemberSession(member.id, deviceLabel(req));
  const res = NextResponse.json({ member: toMemberPublic(member), token }, { status: 201 });
  setSessionCookie(res, memberCookie(party.id), token);
  return res;
});
