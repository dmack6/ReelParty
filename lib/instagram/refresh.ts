import "server-only";
import { db } from "@/lib/db/server";
import { fetchMetadata } from "@/lib/instagram/metadata";
import { resolveShareLink } from "@/lib/instagram/resolve";
import type { ReelRow } from "@/lib/db/types";

type RefreshRow = Pick<ReelRow, "id" | "season_id" | "member_id" | "shortcode" | "share_id" | "canonical_url" | "submitted_at">;

const GIVE_UP_AFTER_MS = 3 * 24 * 3600_000;

/**
 * Best-effort follow-up after a submission (and from the daily cron):
 *  1. If it's an unresolved /share/ link, try resolving it again. If the resolved
 *     Reel is already in the vault, fold this drop into a co-sign.
 *  2. Fetch oEmbed metadata + health.
 * Never throws.
 */
export async function refreshReel(r: RefreshRow): Promise<void> {
  try {
    let canonical = r.canonical_url;

    if (!r.shortcode && r.share_id) {
      const resolved = await resolveShareLink(r.canonical_url);
      if (resolved) {
        const { data: existing } = await db()
          .from("reels")
          .select("id, member_id")
          .eq("season_id", r.season_id)
          .eq("shortcode", resolved.shortcode)
          .maybeSingle<{ id: string; member_id: string }>();
        if (existing) {
          if (existing.member_id !== r.member_id) {
            await db().from("reel_cosigns").upsert({ reel_id: existing.id, member_id: r.member_id }, { ignoreDuplicates: true });
          }
          await db().from("reels").delete().eq("id", r.id);
          return;
        }
        await db()
          .from("reels")
          .update({ shortcode: resolved.shortcode, kind: resolved.kind, canonical_url: resolved.canonicalUrl, health: "unknown" })
          .eq("id", r.id);
        canonical = resolved.canonicalUrl;
      } else {
        const stale = Date.now() - new Date(r.submitted_at).getTime() > GIVE_UP_AFTER_MS;
        await db()
          .from("reels")
          .update({ health: "unresolved", meta_status: stale ? "unavailable" : "pending", health_checked_at: new Date().toISOString() })
          .eq("id", r.id);
        return;
      }
    }

    const meta = await fetchMetadata(canonical);
    const now = new Date().toISOString();
    const transient = meta.health === null;
    const stale = Date.now() - new Date(r.submitted_at).getTime() > GIVE_UP_AFTER_MS;
    await db()
      .from("reels")
      .update({
        meta_status: transient && !stale ? "pending" : meta.metaStatus,
        creator_handle: meta.creatorHandle,
        caption_snippet: meta.captionSnippet,
        meta_fetched_at: now,
        ...(meta.health ? { health: meta.health, health_checked_at: now } : {}),
      })
      .eq("id", r.id);
  } catch (err) {
    console.error("[reelparty] refreshReel failed", r.id, err);
  }
}
