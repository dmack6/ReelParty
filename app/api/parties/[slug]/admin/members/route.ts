import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import type { MemberRow } from "@/lib/db/types";
import { body, handler, HttpError, ok, UUID_RE, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireHost } from "@/lib/auth/session";
import { toMemberPublic } from "@/lib/vault/dto";

/** Host: who's in, how many drops each (counts only), how many devices, last seen. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireHost(req, party);
  const [members, reels, sessions] = await Promise.all([
    db().from("members").select("*").eq("party_id", party.id).order("created_at").returns<MemberRow[]>().then(must),
    db().from("reels").select("member_id").eq("season_id", season.id).returns<{ member_id: string }[]>().then(must),
    db()
      .from("member_sessions")
      .select("member_id, members!inner(party_id)")
      .eq("members.party_id", party.id)
      .is("revoked_at", null)
      .then(must) as Promise<{ member_id: string }[]>,
  ]);
  const count = (arr: { member_id: string }[], id: string) => arr.filter((x) => x.member_id === id).length;
  return ok({
    members: members.map((m) => ({
      ...toMemberPublic(m),
      drops: count(reels, m.id),
      devices: count(sessions, m.id),
      hasPin: Boolean(m.recovery_pin_hash),
      lastSeenAt: m.last_seen_at,
    })),
  });
});

const Remove = z.object({ memberId: z.string().regex(UUID_RE) });

/** Host: remove someone (a stranger got the link). Their drops go with them. */
export const DELETE = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await requireHost(req, party);
  const { memberId } = await body(req, Remove);
  const m = must(await db().from("members").select("id, is_host").eq("id", memberId).eq("party_id", party.id).maybeSingle<{ id: string; is_host: boolean }>());
  if (!m) throw new HttpError(404, "not_found", "Not in this party.");
  if (m.is_host) throw new HttpError(400, "is_host", "That's you. Hosts can't remove themselves.");
  must(await db().from("members").delete().eq("id", memberId));
  return ok({ removed: memberId });
});
