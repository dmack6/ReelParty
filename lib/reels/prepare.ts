import "server-only";
import { db, must } from "@/lib/db/server";
import type { MemberRow, SeasonRow } from "@/lib/db/types";
import { HttpError } from "@/lib/http";
import { PARSE_MESSAGES, parseInstagram, type IgKind } from "@/lib/instagram/parse";
import { resolveShareLink } from "@/lib/instagram/resolve";
import { vaultIsOpenToAll } from "@/lib/party";

export interface PreparedLink {
  kind: IgKind;
  shortcode: string | null;
  shareId: string | null;
  canonicalUrl: string;
  resolved: boolean; // false = /share/ link we couldn't resolve yet (saved anyway)
}

/** Messy text in → canonical link out. Throws a friendly 400 if there's no usable link. */
export async function prepareLink(text: string): Promise<PreparedLink> {
  const p = parseInstagram(text);
  if (!p.ok) throw new HttpError(400, p.reason, PARSE_MESSAGES[p.reason]);
  if (p.type === "media") {
    return { kind: p.kind, shortcode: p.shortcode, shareId: null, canonicalUrl: p.canonicalUrl, resolved: true };
  }
  const r = await resolveShareLink(p.url);
  if (r) return { kind: r.kind, shortcode: r.shortcode, shareId: null, canonicalUrl: r.canonicalUrl, resolved: true };
  return { kind: p.kind, shortcode: null, shareId: p.shareId, canonicalUrl: p.url, resolved: false };
}

export interface DuplicateInfo {
  reelId: string;
  mine: boolean;
  by: string | null; // submitter's name, or null when naming them would spoil Mystery Mode
  cosigned: boolean;
  message: string;
}

async function mysteryOn(seasonId: string): Promise<boolean> {
  const row = must(
    await db().from("watch_sessions").select("mystery_mode").eq("season_id", seasonId).maybeSingle<{ mystery_mode: boolean }>(),
  );
  return row?.mystery_mode ?? true;
}

/**
 * Shape the "already in the vault" answer. Names the submitter only when that
 * can't spoil anything: Mystery Mode is off, or the vault is open to everyone.
 */
export async function describeDuplicate(
  season: SeasonRow,
  me: MemberRow,
  reelId: string,
  ownerId: string,
): Promise<DuplicateInfo> {
  if (ownerId === me.id) {
    return { reelId, mine: true, by: null, cosigned: false, message: "You already dropped this one." };
  }
  const [cos, mystery, owner] = await Promise.all([
    db().from("reel_cosigns").select("reel_id").eq("reel_id", reelId).eq("member_id", me.id).maybeSingle(),
    mysteryOn(season.id),
    db().from("members").select("display_name").eq("id", ownerId).maybeSingle<{ display_name: string }>(),
  ]);
  const canName = !mystery || vaultIsOpenToAll(season);
  const by = canName ? (owner.data?.display_name ?? null) : null;
  return {
    reelId,
    mine: false,
    by,
    cosigned: Boolean(cos.data),
    message: by ? `Already in. ${by} got there first.` : "Already in. Someone got there first.",
  };
}
