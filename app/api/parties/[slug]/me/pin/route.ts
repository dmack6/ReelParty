import type { NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { limit } from "@/lib/ratelimit";
import { requireMember } from "@/lib/auth/session";
import { hashPin } from "@/lib/auth/crypto";
import { isPin } from "@/lib/sanitize";

const Input = z.object({ pin: z.string().max(8).nullable() });

/** Set, change or clear your personal recovery PIN. `null` clears it. */
export const PUT = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  const me = await requireMember(req, party);
  await limit(`setpin:m:${me.id}`, 3600, 10);
  const { pin } = await body(req, Input);
  if (pin !== null && !isPin(pin)) throw new HttpError(400, "invalid", "PIN is 4 digits.");
  must(
    await db()
      .from("members")
      .update({ recovery_pin_hash: pin ? bytea(hashPin(pin, me.id)) : null })
      .eq("id", me.id),
  );
  return ok({ hasPin: pin !== null });
});
