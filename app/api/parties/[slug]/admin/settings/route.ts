import type { NextRequest } from "next/server";
import { z } from "zod";
import { bytea, db, must } from "@/lib/db/server";
import { body, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireHost } from "@/lib/auth/session";
import { hashPin } from "@/lib/auth/crypto";
import { cleanText, isPin, isSingleEmoji, isTimeZone } from "@/lib/sanitize";

/** Host: current settings (no Reel content). */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireHost(req, party);
  return ok({
    name: party.name,
    emoji: party.cover_emoji,
    timezone: party.timezone,
    nsfwEnabled: party.nsfw_enabled,
    hasRoomPin: Boolean(party.room_pin_hash),
    season: {
      number: season.number,
      status: season.status,
      meetupAt: season.meetup_at,
      vaultMode: season.vault_mode,
      maxPerMember: season.max_per_member,
      maxPerDay: season.max_per_day,
    },
  });
});

const Input = z.object({
  name: z.string().max(200).optional(),
  emoji: z.string().max(16).optional(),
  timezone: z.string().max(64).optional(),
  nsfwEnabled: z.boolean().optional(),
  roomPin: z.string().nullable().optional(), // null clears it
  meetupAt: z.iso.datetime({ offset: true }).nullable().optional(),
  vaultMode: z.boolean().optional(),
  maxPerMember: z.number().int().min(1).max(500).nullable().optional(),
  maxPerDay: z.number().int().min(1).max(50).nullable().optional(),
});

export const PATCH = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireHost(req, party);
  const input = await body(req, Input);

  const p: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const n = cleanText(input.name, 60);
    if (!n) throw new HttpError(400, "invalid", "The party needs a name.");
    p.name = n;
  }
  if (input.emoji !== undefined) {
    if (!isSingleEmoji(input.emoji)) throw new HttpError(400, "invalid", "Pick one emoji.");
    p.cover_emoji = input.emoji;
  }
  if (input.timezone !== undefined) {
    if (!isTimeZone(input.timezone)) throw new HttpError(400, "invalid", "Unknown time zone.");
    p.timezone = input.timezone;
  }
  if (input.nsfwEnabled !== undefined) p.nsfw_enabled = input.nsfwEnabled;
  if (input.roomPin !== undefined) {
    if (input.roomPin !== null && !isPin(input.roomPin)) throw new HttpError(400, "invalid", "Room PIN is 4 digits.");
    p.room_pin_hash = input.roomPin ? bytea(hashPin(input.roomPin, party.id)) : null;
  }

  const s: Record<string, unknown> = {};
  if (input.meetupAt !== undefined) s.meetup_at = input.meetupAt;
  if (input.vaultMode !== undefined) s.vault_mode = input.vaultMode;
  if (input.maxPerMember !== undefined) s.max_per_member = input.maxPerMember;
  if (input.maxPerDay !== undefined) s.max_per_day = input.maxPerDay;

  if (Object.keys(p).length) must(await db().from("parties").update(p).eq("id", party.id));
  if (Object.keys(s).length) must(await db().from("seasons").update(s).eq("id", season.id));
  return ok({ saved: true });
});
