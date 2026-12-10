import type { NextRequest } from "next/server";
import { handler, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { getHost, getMember } from "@/lib/auth/session";
import { listMembers } from "@/lib/vault/queries";
import { toMemberPublic } from "@/lib/vault/dto";

/**
 * The public shell: enough to render the join screen. No reel data at all.
 * The member list (for "I've already joined") is withheld when a room PIN is set,
 * until the requester is a member or host.
 */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const [me, host] = await Promise.all([getMember(req, party), getHost(req, party)]);
  const pinRequired = Boolean(party.room_pin_hash);
  const showMembers = !pinRequired || Boolean(me || host);

  return ok({
    party: { slug: party.slug, name: party.name, emoji: party.cover_emoji, theme: party.theme, nsfwEnabled: party.nsfw_enabled },
    season: { number: season.number, status: season.status, meetupAt: season.meetup_at },
    pinRequired,
    me: me ? toMemberPublic(me) : null,
    host: host ? { scope: host.scope } : null,
    members: showMembers ? (await listMembers(party.id)).map(toMemberPublic) : null,
  });
});
