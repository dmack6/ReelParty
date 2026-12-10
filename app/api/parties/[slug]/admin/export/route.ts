import type { NextRequest } from "next/server";
import { db, must } from "@/lib/db/server";
import type { MemberRow, ReelRow, SeasonRow } from "@/lib/db/types";
import { handler, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { requireHost } from "@/lib/auth/session";

const COLUMNS = [
  "season",
  "submitted_at",
  "submitter",
  "url",
  "shortcode",
  "kind",
  "vibe",
  "note",
  "dedicated_to",
  "cosigned_by",
  "hall_of_fame",
  "watched_at",
  "health",
  "creator_handle",
  "reactions",
  "upvotes",
] as const;

// Quote everything; neutralize spreadsheet formula injection (=, +, -, @ at the start).
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/**
 * Host backup: every Reel in every season, as CSV or JSON. This is the one host
 * view that shows everything, so the admin page asks before downloading.
 */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  await requireHost(req, party);
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";

  const [seasons, members, reels] = await Promise.all([
    db().from("seasons").select("*").eq("party_id", party.id).returns<SeasonRow[]>().then(must),
    db().from("members").select("*").eq("party_id", party.id).returns<MemberRow[]>().then(must),
    db().from("reels").select("*").eq("party_id", party.id).order("submitted_at").returns<ReelRow[]>().then(must),
  ]);
  const ids = reels.map((r) => r.id);
  const [cos, rx, votes] = ids.length
    ? await Promise.all([
        db().from("reel_cosigns").select("reel_id, member_id").in("reel_id", ids).returns<{ reel_id: string; member_id: string }[]>().then(must),
        db().from("reel_reactions").select("reel_id, emoji, count").in("reel_id", ids).returns<{ reel_id: string; emoji: string; count: number }[]>().then(must),
        db().from("reel_votes").select("reel_id").in("reel_id", ids).returns<{ reel_id: string }[]>().then(must),
      ])
    : [[], [], []];

  const name = new Map(members.map((m) => [m.id, m.display_name]));
  const seasonNo = new Map(seasons.map((s) => [s.id, s.number]));
  const rows = reels.map((r) => ({
    season: seasonNo.get(r.season_id) ?? null,
    submitted_at: r.submitted_at,
    submitter: name.get(r.member_id) ?? null,
    url: r.canonical_url,
    shortcode: r.shortcode,
    kind: r.kind,
    vibe: r.vibe,
    note: r.note,
    dedicated_to: r.dedicated_to_member_id ? name.get(r.dedicated_to_member_id) ?? null : r.dedication_text,
    cosigned_by: cos.filter((c) => c.reel_id === r.id).map((c) => name.get(c.member_id)).filter(Boolean).join("; "),
    hall_of_fame: Boolean(r.starred_at),
    watched_at: r.watched_at,
    health: r.health,
    creator_handle: r.creator_handle,
    reactions: Object.fromEntries(rx.filter((x) => x.reel_id === r.id).map((x) => [x.emoji, x.count])),
    upvotes: votes.filter((v) => v.reel_id === r.id).length,
  }));

  const base = party.slug.replace(/-[a-z0-9]+$/, "");
  const date = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    const lines = [COLUMNS.join(",")].concat(
      rows.map((r) =>
        COLUMNS.map((c) => {
          const v = r[c];
          if (c === "reactions") return cell(Object.entries(v as Record<string, number>).map(([e, n]) => `${e}${n}`).join(" "));
          return cell(v);
        }).join(","),
      ),
    );
    return new Response("﻿" + lines.join("\r\n") + "\r\n", {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${base}-reels-${date}.csv"`,
        "cache-control": "no-store",
      },
    });
  }
  return new Response(
    JSON.stringify(
      {
        party: { name: party.name, slug: party.slug, exportedAt: new Date().toISOString() },
        seasons: seasons.map((s) => ({ number: s.number, status: s.status, meetupAt: s.meetup_at })),
        members: members.map((m) => ({ name: m.display_name, emoji: m.avatar_emoji, joinedAt: m.created_at })),
        reels: rows,
      },
      null,
      2,
    ),
    {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${base}-reels-${date}.json"`,
        "cache-control": "no-store",
      },
    },
  );
});
