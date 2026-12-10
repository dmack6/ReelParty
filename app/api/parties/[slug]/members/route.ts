import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, handler, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { checkRoomPin } from "@/lib/auth/roomPin";
import { listMembers } from "@/lib/vault/queries";
import { toMemberPublic } from "@/lib/vault/dto";

const Input = z.object({ roomPin: z.string().nullish() });

/** The "I've already joined" name list for PIN-protected parties: room PIN in, names out. */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  const { roomPin } = await body(req, Input);
  await checkRoomPin(req, party, roomPin);
  return ok({ members: (await listMembers(party.id)).map(toMemberPublic) });
});
