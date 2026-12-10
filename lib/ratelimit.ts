import "server-only";
import { db } from "@/lib/db/server";
import { HttpError } from "@/lib/http";

/**
 * Fixed-window limiter backed by rp_rate_limit() in Postgres.
 * `failOpen` decides what happens if the DB call itself fails:
 * open for low-stakes things (submitting), closed for PIN guesses.
 */
export async function limit(
  bucket: string,
  windowSeconds: number,
  max: number,
  opts: { failOpen?: boolean; message?: string } = {},
) {
  const { data, error } = await db().rpc("rp_rate_limit", {
    p_bucket: bucket.slice(0, 200),
    p_window_s: windowSeconds,
    p_max: max,
  });
  if (error) {
    console.error("[reelparty] rate limit check failed", error.message);
    if (opts.failOpen) return;
    throw new HttpError(503, "busy", "Hang on a second and try again.");
  }
  if (data !== true) {
    throw new HttpError(429, "slow_down", opts.message ?? "Easy. Give it a minute.", { retryAfter: windowSeconds });
  }
}
