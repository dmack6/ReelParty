import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import { body, handler, HttpError, ok, UUID_RE, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireHost } from "@/lib/auth/session";

/** Host: list pending "let me back in" requests. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await requireHost(req, party);
  const rows = must(
    await db()
      .from("member_claims")
      .select("id, member_id, requested_at, members!inner(display_name, avatar_emoji, avatar_color)")
      .eq("party_id", party.id)
      .eq("status", "pending")
      .order("requested_at", { ascending: true }),
  ) as unknown as {
    id: string;
    member_id: string;
    requested_at: string;
    members: { display_name: string; avatar_emoji: string; avatar_color: string };
  }[];
  return ok({
    claims: rows.map((r) => ({
      id: r.id,
      memberId: r.member_id,
      name: r.members.display_name,
      emoji: r.members.avatar_emoji,
      color: r.members.avatar_color,
      requestedAt: r.requested_at,
    })),
  });
});

const Decide = z.object({ claimId: z.string().regex(UUID_RE), approve: z.boolean() });

/** Host: approve or deny. */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await requireHost(req, party);
  const { claimId, approve } = await body(req, Decide);
  const updated = must(
    await db()
      .from("member_claims")
      .update({ status: approve ? "approved" : "denied", resolved_at: new Date().toISOString() })
      .eq("id", claimId)
      .eq("party_id", party.id)
      .eq("status", "pending")
      .select("id"),
  ) as { id: string }[];
  if (!updated.length) throw new HttpError(404, "not_found", "That request is gone.");
  return ok({ id: claimId, status: approve ? "approved" : "denied" });
});
