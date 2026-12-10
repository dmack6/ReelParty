import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { db, must } from "@/lib/db/server";
import { env } from "@/lib/env";
import { fail, handler, ok } from "@/lib/http";
import { refreshReel } from "@/lib/instagram/refresh";
import type { ReelRow } from "@/lib/db/types";

export const maxDuration = 60;

/**
 * Daily (vercel.json). Three jobs:
 *  1. Real database activity, so Supabase's free tier never pauses the project
 *     during a quiet week of the collection window.
 *  2. Housekeeping: expired codes, old rate-limit windows, stale claims.
 *  3. Retry metadata / unresolved share links for recent drops.
 * Vercel sends `Authorization: Bearer $CRON_SECRET` when that variable is set.
 */
export const GET = handler(async (req: NextRequest) => {
  const secret = env().CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return fail(401, "unauthorized", "Nope.");
  }

  must(await db().rpc("rp_housekeeping"));

  const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  const pending = must(
    await db()
      .from("reels")
      .select("id, season_id, member_id, shortcode, share_id, canonical_url, submitted_at")
      .eq("meta_status", "pending")
      .lt("submitted_at", fiveMinAgo)
      .order("submitted_at", { ascending: true })
      .limit(15)
      .returns<Pick<ReelRow, "id" | "season_id" | "member_id" | "shortcode" | "share_id" | "canonical_url" | "submitted_at">[]>(),
  );
  // Spaced out: Meta doesn't publish tokenless oEmbed rate limits.
  for (const r of pending) {
    await refreshReel(r);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  return ok({ ok: true, refreshed: pending.length, at: new Date().toISOString() });
});
