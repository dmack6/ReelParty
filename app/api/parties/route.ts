import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, clientIp, handler, HttpError, origin } from "@/lib/http";
import { limit } from "@/lib/ratelimit";
import { cleanText, isHexColor, isPin, isSingleEmoji, isTimeZone } from "@/lib/sanitize";
import { makeSlug } from "@/lib/slug";
import { hashPin, newToken, sha256 } from "@/lib/auth/crypto";
import { createMemberSession, deviceLabel, hostCookie, memberCookie, setSessionCookie } from "@/lib/auth/session";

const Input = z.object({
  name: z.string().max(200),
  emoji: z.string().max(16).optional(),
  timezone: z.string().max(64).optional(),
  meetupAt: z.iso.datetime({ offset: true }).nullish(),
  pin: z.string().nullish(),
  vaultMode: z.boolean().default(true),
  maxPerMember: z.number().int().min(1).max(500).nullish(),
  maxPerDay: z.number().int().min(1).max(50).nullish(),
  nsfwEnabled: z.boolean().default(false),
  // The host is usually also a player. Optional so a host can run a party without dropping Reels.
  host: z
    .object({ displayName: z.string().max(100), emoji: z.string().max(16), color: z.string().max(7) })
    .nullish(),
});

export const POST = handler(async (req: NextRequest) => {
  await limit(`create:ip:${clientIp(req)}`, 3600, 10, { message: "That's a lot of parties. Try again later." });
  const input = await body(req, Input);

  const name = cleanText(input.name, 60);
  if (!name) throw new HttpError(400, "invalid", "Give the party a name.");
  const emoji = input.emoji && isSingleEmoji(input.emoji) ? input.emoji : "🎬";
  const timezone = input.timezone && isTimeZone(input.timezone) ? input.timezone : "UTC";
  if (input.pin && !isPin(input.pin)) throw new HttpError(400, "invalid", "Room PIN is 4 digits.");
  if (input.meetupAt && new Date(input.meetupAt).getTime() < Date.now() - 86400_000) {
    throw new HttpError(400, "invalid", "That meetup date already happened.");
  }

  let hostMember: { name: string; emoji: string; color: string } | null = null;
  if (input.host) {
    const hn = cleanText(input.host.displayName, 24);
    if (!hn || !isSingleEmoji(input.host.emoji) || !isHexColor(input.host.color)) {
      throw new HttpError(400, "invalid", "Pick a name, an emoji and a color.");
    }
    hostMember = { name: hn, emoji: input.host.emoji, color: input.host.color.toLowerCase() };
  }

  const partyId = randomUUID();
  const slug = makeSlug(name);
  const hostToken = newToken();

  must(
    await db().from("parties").insert({
      id: partyId,
      slug,
      name,
      cover_emoji: emoji,
      timezone,
      room_pin_hash: input.pin ? bytea(hashPin(input.pin, partyId)) : null,
      nsfw_enabled: input.nsfwEnabled,
    }),
  );

  // No multi-statement transactions over PostgREST: if any later step fails,
  // delete the party (everything else cascades) and surface the error.
  try {
    const season = must(
      await db()
        .from("seasons")
        .insert({
          party_id: partyId,
          number: 1,
          meetup_at: input.meetupAt ?? null,
          vault_mode: input.vaultMode,
          max_per_member: input.maxPerMember ?? null,
          max_per_day: input.maxPerDay ?? null,
        })
        .select("id")
        .single<{ id: string }>(),
    );
    must(await db().from("watch_sessions").insert({ season_id: season.id }));
    must(
      await db()
        .from("host_sessions")
        .insert({ party_id: partyId, scope: "master", token_hash: bytea(sha256(hostToken)), label: "Host link" }),
    );

    let memberToken: string | null = null;
    let memberId: string | null = null;
    if (hostMember) {
      const m = must(
        await db()
          .from("members")
          .insert({
            party_id: partyId,
            display_name: hostMember.name,
            avatar_emoji: hostMember.emoji,
            avatar_color: hostMember.color,
            is_host: true,
          })
          .select("id")
          .single<{ id: string }>(),
      );
      memberId = m.id;
      memberToken = await createMemberSession(m.id, deviceLabel(req));
      must(await db().from("activity_events").insert({ season_id: season.id, member_id: m.id, kind: "joined" }));
    }

    const base = origin(req);
    const res = NextResponse.json(
      {
        slug,
        inviteUrl: `${base}/p/${slug}`,
        hostUrl: `${base}/p/${slug}?host=${hostToken}`,
        hostToken,
        memberId,
        memberToken,
      },
      { status: 201 },
    );
    setSessionCookie(res, hostCookie(partyId), hostToken);
    if (memberToken) setSessionCookie(res, memberCookie(partyId), memberToken);
    return res;
  } catch (err) {
    await db().from("parties").delete().eq("id", partyId);
    throw err;
  }
});
