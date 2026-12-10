import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import { body, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { getHost } from "@/lib/auth/session";
import { buildQueue, rebuildTail } from "@/lib/queue/build";
import { broadcast, topics } from "@/lib/realtime/server";
import { asQueueItems, getWatchRow, seasonReels, tvState, type WatchRow } from "@/lib/watch/state";
import type { PartyRow, SeasonRow } from "@/lib/db/types";

async function requireScreen(req: NextRequest, party: PartyRow) {
  const h = await getHost(req, party);
  if (!h) throw new HttpError(403, "not_host", "This screen isn't paired with the party.");
  return h;
}

/** Full watch-night state for the TV and the host's remote. Spoils everything: host/screen only. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireScreen(req, party);
  return ok(await tvState(party, season));
});

const Settings = z.object({
  queueMode: z.enum(["round_robin", "vibe_chapters", "chronological", "shuffle"]).optional(),
  hideRisky: z.boolean().optional(),
  unwatchedOnly: z.boolean().optional(),
  mystery: z.boolean().optional(),
});

const Command = z.discriminatedUnion("cmd", [
  // `confirmed` is only sent after the host has said yes twice in the UI.
  z.object({ cmd: z.literal("start"), settings: Settings.optional(), confirmed: z.literal(true) }),
  z.object({ cmd: z.literal("restart"), settings: Settings.optional(), confirmed: z.literal(true) }),
  z.object({ cmd: z.literal("next") }),
  z.object({ cmd: z.literal("prev") }),
  z.object({ cmd: z.literal("goto"), index: z.number().int().min(0) }),
  z.object({ cmd: z.literal("reveal") }),
  z.object({ cmd: z.literal("star") }),
  z.object({ cmd: z.literal("flag") }),
  z.object({ cmd: z.literal("mystery") }),
  z.object({ cmd: z.literal("qr") }),
  z.object({ cmd: z.literal("settings"), settings: Settings }),
  z.object({ cmd: z.literal("end") }),
]);
const Input = z.object({ expectedVersion: z.number().int().optional() }).and(Command);

/**
 * One endpoint for every remote button and TV key. Optimistic concurrency on
 * `version`: two people tapping Next at once skip one Reel, not two.
 */
export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  const who = await requireScreen(req, party);
  const input = await body(req, Input);
  const row = await getWatchRow(season.id);

  if (input.expectedVersion !== undefined && input.expectedVersion !== row.version) {
    throw new HttpError(409, "stale", "Someone else just pressed a button.", { state: await tvState(party, season) });
  }

  const patch: Partial<WatchRow> = {};
  const now = new Date().toISOString();
  const currentId = row.queue[row.cursor];
  let seasonPatch: Partial<SeasonRow> | null = null;

  const settingsPatch = (s: z.infer<typeof Settings> | undefined) => {
    if (!s) return;
    if (s.queueMode) patch.queue_mode = s.queueMode;
    if (s.hideRisky !== undefined) patch.hide_risky = s.hideRisky;
    if (s.unwatchedOnly !== undefined) patch.unwatched_only = s.unwatchedOnly;
    if (s.mystery !== undefined) patch.mystery_mode = s.mystery;
  };
  const optsFrom = (r: WatchRow) => ({
    mode: (patch.queue_mode ?? r.queue_mode),
    seed: patch.shuffle_seed ?? r.shuffle_seed,
    hideRisky: patch.hide_risky ?? r.hide_risky,
    unwatchedOnly: patch.unwatched_only ?? r.unwatched_only,
  });

  switch (input.cmd) {
    case "start":
    case "restart": {
      if (season.status === "ended" || season.status === "archived") throw new HttpError(409, "ended", "This party's over. Start a new season from admin.");
      if (input.cmd === "start" && row.started_at && season.status === "watching") break; // already running: resume
      settingsPatch(input.settings);
      if (input.cmd === "restart") {
        patch.shuffle_seed = Math.floor(Math.random() * 2147483647);
        patch.night = row.night + 1;
      }
      const reels = await seasonReels(season.id);
      patch.queue = buildQueue(asQueueItems(reels), optsFrom(row));
      patch.cursor = 0;
      patch.revealed = false;
      patch.started_at = row.started_at ?? now;
      if (season.status === "collecting") seasonPatch = { status: "watching", vault_unlocked_at: now };
      break;
    }
    case "next":
      if (currentId) await db().from("reels").update({ watched_at: now }).eq("id", currentId).is("watched_at", null);
      patch.cursor = Math.min(row.cursor + 1, row.queue.length);
      patch.revealed = false;
      break;
    case "prev":
      patch.cursor = Math.max(row.cursor - 1, 0);
      patch.revealed = false;
      break;
    case "goto":
      patch.cursor = Math.min(input.index, row.queue.length);
      patch.revealed = false;
      break;
    case "reveal":
      patch.revealed = !row.revealed;
      break;
    case "star": {
      if (!currentId) break;
      const cur = must(await db().from("reels").select("starred_at").eq("id", currentId).single<{ starred_at: string | null }>());
      await db().from("reels").update({ starred_at: cur.starred_at ? null : now }).eq("id", currentId);
      break;
    }
    case "flag":
      if (currentId) {
        await db().from("reels").update({ flagged_broken_at: now, health: "broken", health_checked_at: now }).eq("id", currentId);
        patch.cursor = Math.min(row.cursor + 1, row.queue.length);
        patch.revealed = false;
      }
      break;
    case "mystery":
      patch.mystery_mode = !row.mystery_mode;
      break;
    case "qr":
      patch.qr_visible = !row.qr_visible;
      break;
    case "settings": {
      settingsPatch(input.settings);
      const structural = ["queueMode", "hideRisky", "unwatchedOnly"].some((k) => k in input.settings);
      if (structural && row.started_at) {
        const reels = await seasonReels(season.id);
        patch.queue = rebuildTail(row.queue, row.cursor, asQueueItems(reels), optsFrom(row));
      }
      break;
    }
    case "end":
      if (who.scope === "screen") throw new HttpError(403, "not_host", "Only the host can end the party.");
      seasonPatch = { status: "ended" };
      break;
  }

  if (seasonPatch) must(await db().from("seasons").update(seasonPatch).eq("id", season.id));

  // Always bump the version (star changes a reel, not the row, but clients still need to refetch).
  const updated = must(
    await db()
      .from("watch_sessions")
      .update({ ...patch, version: row.version + 1 })
      .eq("season_id", season.id)
      .eq("version", row.version)
      .select("version")
      .maybeSingle<{ version: number }>(),
  );
  if (!updated) throw new HttpError(409, "stale", "Someone else just pressed a button.", { state: await tvState(party, season) });

  const fresh = seasonPatch ? { ...season, ...seasonPatch } : season;
  await broadcast(topics(season).ctl, "state", { v: updated.version });
  return ok(await tvState(party, fresh as SeasonRow));
});
