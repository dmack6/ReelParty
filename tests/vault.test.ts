import { describe, expect, it } from "vitest";
import { buildDashboard } from "@/lib/vault/dto";
import { leaderboard } from "@/lib/vault/leaderboard";
import type { MemberRow, PartyRow, ReelRow, SeasonRow, Vibe } from "@/lib/db/types";

const party: PartyRow = {
  id: "p1", slug: "cabin-trip-k9x2mq7h", name: "Cabin", cover_emoji: "🎬", theme: "obsidian",
  timezone: "UTC", room_pin_hash: null, nsfw_enabled: false, created_at: "", deleted_at: null,
};
const season: SeasonRow = {
  id: "s1", party_id: "p1", number: 1, title: null, status: "collecting", meetup_at: null, vault_mode: true,
  vault_unlocked_at: null, max_per_member: null, max_per_day: null, channel_key: "CHANNELKEY", ctl_secret: "CTLSECRET", created_at: "",
};
const member = (id: string, name: string): MemberRow => ({
  id, party_id: "p1", display_name: name, name_key: name.toLowerCase(), avatar_emoji: "🦊", avatar_color: "#e5a00d",
  recovery_pin_hash: "\\xdeadbeef", is_host: false, created_at: "", last_seen_at: null,
});
const reel = (id: string, memberId: string, code: string, vibe: Vibe | null = null): ReelRow => ({
  id, season_id: "s1", party_id: "p1", member_id: memberId, shortcode: code, share_id: null, kind: "reel",
  canonical_url: `https://www.instagram.com/reel/${code}/`, raw_input: `look https://www.instagram.com/reel/${code}/?igsh=x`,
  vibe, note: `SECRET NOTE ${code}`, dedicated_to_member_id: null, dedication_text: `SECRET DEDICATION ${code}`, is_risky: false,
  meta_status: "ok", creator_handle: `creator_${code}`, caption_snippet: `SECRET CAPTION ${code}`, thumbnail_url: `https://cdn.example/${code}.jpg`,
  health: "ok", watched_at: null, starred_at: null, submitted_at: "2026-12-01T00:00:00Z",
});

describe("locked vault dashboard", () => {
  const alex = member("m-alex", "Alex");
  const sam = member("m-sam", "Sam");
  const alexReels = [reel("r1", "m-alex", "ALEXcode001", "unhinged"), reel("r2", "m-alex", "ALEXcode002")];
  const samReel = reel("r3", "m-sam", "SAMcode0001", "wholesome");

  const dash = buildDashboard({
    party, season, me: sam, isHost: true, members: [alex, sam],
    facts: [...alexReels, samReel].map((r) => ({ member_id: r.member_id, vibe: r.vibe, submitted_at: r.submitted_at })),
    mine: [samReel], cosignCounts: new Map(),
    activity: [{ id: 1, season_id: "s1", member_id: "m-alex", kind: "dropped", vibe: "unhinged", created_at: "2026-12-01T00:00:00Z" }],
  });
  const json = JSON.stringify(dash);

  it("contains nothing identifying anyone else's drops, even for the host", () => {
    for (const r of alexReels) {
      for (const secret of [r.shortcode!, r.canonical_url, r.note!, r.caption_snippet!, r.dedication_text!, r.thumbnail_url!, r.creator_handle!, r.id]) {
        expect(json).not.toContain(secret);
      }
    }
    expect(dash.allReels).toBeUndefined();
    expect(dash.season.locked).toBe(true);
  });

  it("never leaks secrets or PIN hashes", () => {
    for (const s of ["CHANNELKEY", "CTLSECRET", "deadbeef"]) expect(json).not.toContain(s);
  });

  it("does include your own drops in full, plus counts", () => {
    expect(dash.myDrops).toHaveLength(1);
    expect(dash.myDrops[0]!.url).toBe(samReel.canonical_url);
    expect(dash.stats).toMatchObject({ total: 3, contributors: 2, estMinutes: 2 });
    expect(dash.vibes).toEqual({ unhinged: 1, wholesome: 1 });
  });

  it("opens up only when explicitly given open reels", () => {
    const open = buildDashboard({
      party, season: { ...season, vault_mode: false }, me: sam, isHost: false, members: [alex, sam],
      facts: [], mine: [], cosignCounts: new Map(), activity: [], openReels: [...alexReels, samReel],
    });
    expect(open.season.locked).toBe(false);
    expect(open.allReels).toHaveLength(3);
    expect(open.allReels![0]!.by?.name).toBe("Alex");
  });
});

describe("leaderboard", () => {
  it("ranks with ties, MVP, Lurker and vibe badges", () => {
    const members = ["a", "b", "c", "d"].map((id) => ({ id }));
    const f = (member_id: string, vibe: Vibe | null = null) => ({ member_id, vibe });
    const rows = leaderboard(members, [
      f("a"), f("a"), f("a"), f("a"), f("a"),
      f("b", "brainrot"), f("b", "brainrot"), f("b", "brainrot"),
      f("c"), f("c"), f("c"),
    ]);
    expect(rows.map((r) => [r.memberId, r.rank, r.count, r.badge])).toEqual([
      ["a", 1, 5, "MVP"],
      ["b", 2, 3, "Certified Brainrot"],
      ["c", 2, 3, null],
      ["d", 4, 0, "Lurker"],
    ]);
  });
  it("gives no MVP on a tie for first", () => {
    const rows = leaderboard([{ id: "a" }, { id: "b" }], [{ member_id: "a", vibe: null }, { member_id: "a", vibe: null }, { member_id: "a", vibe: null }, { member_id: "b", vibe: null }, { member_id: "b", vibe: null }, { member_id: "b", vibe: null }]);
    expect(rows.every((r) => r.badge !== "MVP")).toBe(true);
  });
});
