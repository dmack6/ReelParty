import "server-only";
import { env } from "@/lib/env";
import type { SeasonRow } from "@/lib/db/types";

/**
 * Channel topics include the season's secret channel_key, which only members,
 * the host and paired screens are ever given.
 *
 *   ctl  server → TV / remote / guests   "state changed, version N" (a hint only)
 *   fx   any device → everyone           emoji reactions + couch presence
 *
 * ctl carries no state, just a version number. Every client refetches from the
 * API, which checks who's asking. A spoofed hint can only cause a harmless refetch.
 */
export function topics(season: Pick<SeasonRow, "id" | "channel_key">) {
  const base = `rp:${season.id}:${season.channel_key}`;
  return { ctl: `${base}:ctl`, fx: `${base}:fx` };
}

/** Server-side broadcast over Supabase Realtime's REST endpoint (no socket held open in serverless). */
export async function broadcast(topic: string, event: string, payload: Record<string, unknown>): Promise<void> {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key } = env();
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json" };
  // Legacy JWT keys also go in Authorization; new sb_secret_ keys are apikey-only.
  if (!key.startsWith("sb_")) headers.authorization = `Bearer ${key}`;
  try {
    const res = await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers,
      body: JSON.stringify({ messages: [{ topic, event, payload, private: false }] }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) console.warn("[reelparty] broadcast failed", res.status);
  } catch (err) {
    // Clients also poll, so a missed hint only costs a couple of seconds.
    console.warn("[reelparty] broadcast error", (err as Error).message);
  }
}
