import "server-only";
import { db, must } from "@/lib/db/server";
import type { PartyRow, SeasonRow } from "@/lib/db/types";
import { HttpError } from "@/lib/http";

export interface PartyContext {
  party: PartyRow;
  season: SeasonRow;
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*-[a-z0-9]{6,}$/;

/** Load a party and its one active season, or 404. Same response for "bad slug" and "no such party". */
export async function loadParty(slug: string): Promise<PartyContext> {
  if (!SLUG_RE.test(slug)) throw new HttpError(404, "not_found", "No party at this link.");
  const party = must(
    await db().from("parties").select("*").eq("slug", slug).is("deleted_at", null).maybeSingle<PartyRow>(),
  );
  if (!party) throw new HttpError(404, "not_found", "No party at this link.");
  const season = must(
    await db()
      .from("seasons")
      .select("*")
      .eq("party_id", party.id)
      .neq("status", "archived")
      .maybeSingle<SeasonRow>(),
  );
  if (!season) throw new HttpError(409, "no_season", "This party has no active season. The host needs to start one.");
  return { party, season };
}

/** Is everything visible to everyone? Vault mode off, or the season is over (recap). */
export const vaultIsOpenToAll = (s: SeasonRow) => !s.vault_mode || s.status === "ended";
