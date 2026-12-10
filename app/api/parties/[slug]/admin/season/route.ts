import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, must } from "@/lib/db/server";
import { body, handler, HttpError, ok, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireHost } from "@/lib/auth/session";
import { broadcast, topics } from "@/lib/realtime/server";

const Input = z.discriminatedUnion("action", [
  // Finish watch night: opens the recap for everyone.
  z.object({ action: z.literal("end") }),
  // Changed your mind after ending: back to watching (or collecting if never started).
  z.object({ action: z.literal("reopen") }),
  // Archive this season and start a fresh vault with the same friends.
  z.object({ action: z.literal("new"), meetupAt: z.iso.datetime({ offset: true }).nullish(), title: z.string().max(60).nullish() }),
]);

export const POST = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  await requireHost(req, party);
  const input = await body(req, Input);
  const now = new Date().toISOString();

  if (input.action === "end") {
    must(await db().from("seasons").update({ status: "ended" }).eq("id", season.id));
  } else if (input.action === "reopen") {
    if (season.status !== "ended") throw new HttpError(409, "not_ended", "It isn't over yet.");
    must(await db().from("seasons").update({ status: season.vault_unlocked_at ? "watching" : "collecting" }).eq("id", season.id));
  } else {
    // Archived seasons get a recap too (see /recap?season=N).
    must(await db().from("seasons").update({ status: "archived", archived_at: now }).eq("id", season.id));
    try {
      const fresh = must(
        await db()
          .from("seasons")
          .insert({
            party_id: party.id,
            number: season.number + 1,
            title: input.title?.trim() || null,
            meetup_at: input.meetupAt ?? null,
            vault_mode: season.vault_mode,
            max_per_member: season.max_per_member,
            max_per_day: season.max_per_day,
          })
          .select("id")
          .single<{ id: string }>(),
      );
      must(await db().from("watch_sessions").insert({ season_id: fresh.id }));
    } catch (err) {
      // Put the old season back rather than leave the party with no active season.
      await db().from("seasons").update({ status: season.status, archived_at: null }).eq("id", season.id);
      throw err;
    }
  }

  await broadcast(topics(season).ctl, "state", { v: Date.now() });
  return ok({ done: input.action });
});
