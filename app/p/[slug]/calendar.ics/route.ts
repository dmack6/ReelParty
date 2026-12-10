import type { NextRequest } from "next/server";
import { handler, origin, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { fail } from "@/lib/http";

// RFC 5545 text escaping and 75-octet line folding.
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** "Add to calendar" for watch night. 3 hours long, reminder the day before. */
export const GET = handler(async (req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party, season } = await loadParty(slug);
  if (!season.meetup_at) return fail(404, "no_date", "No watch night date yet.");

  const start = new Date(season.meetup_at);
  const end = new Date(start.getTime() + 3 * 3600_000);
  const url = `${origin(req)}/p/${party.slug}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ReelParty//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${season.id}@reelparty`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`${party.cover_emoji} ${party.name}: watch night`)}`,
    `DESCRIPTION:${esc(`The vault opens. Last call for Reels: ${url}`)}`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-P1D",
    `DESCRIPTION:${esc(`Tomorrow: ${party.name} watch night. Last call for Reels.`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(fold);

  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="${party.slug.replace(/-[a-z0-9]+$/, "")}-watch-night.ics"`,
      "cache-control": "no-store",
    },
  });
});
