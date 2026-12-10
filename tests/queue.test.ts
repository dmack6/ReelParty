import { describe, expect, it } from "vitest";
import { buildQueue, rebuildTail, syncQueue, type QueueItem } from "@/lib/queue/build";
import type { Vibe } from "@/lib/db/types";

let n = 0;
const item = (member: string, vibe: Vibe | null = null, extra: Partial<QueueItem> = {}): QueueItem => ({
  id: `r${++n}`,
  member_id: member,
  vibe,
  submitted_at: new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString(),
  is_risky: vibe === "risky",
  watched_at: null,
  ...extra,
});
const opts = { mode: "round_robin" as const, seed: 42, hideRisky: false, unwatchedOnly: false };
const runs = (ids: string[], all: QueueItem[]) => {
  const by = new Map(all.map((r) => [r.id, r.member_id]));
  return ids.filter((id, i) => i > 0 && by.get(id) === by.get(ids[i - 1]!)).length;
};

describe("round robin", () => {
  const all = [...Array.from({ length: 12 }, () => item("alex")), ...Array.from({ length: 5 }, () => item("sam")), ...Array.from({ length: 3 }, () => item("kai"))];

  it("includes every reel exactly once", () => {
    const q = buildQueue(all, opts);
    expect(q).toHaveLength(all.length);
    expect(new Set(q).size).toBe(all.length);
  });

  it("is deterministic per seed and changes with the seed", () => {
    expect(buildQueue(all, opts)).toEqual(buildQueue(all, opts));
    expect(buildQueue(all, { ...opts, seed: 7 })).not.toEqual(buildQueue(all, opts));
  });

  it("avoids back-to-back when the counts allow it", () => {
    const fair = [...Array.from({ length: 6 }, () => item("a")), ...Array.from({ length: 5 }, () => item("b")), ...Array.from({ length: 4 }, () => item("c"))];
    for (let seed = 1; seed < 50; seed++) expect(runs(buildQueue(fair, { ...opts, seed }), fair)).toBe(0);
  });

  it("spreads the heavy dropper across the whole night instead of front-loading", () => {
    const q = buildQueue(all, opts);
    const by = new Map(all.map((r) => [r.id, r.member_id]));
    const firstHalfSam = q.slice(0, 10).filter((id) => by.get(id) === "sam").length;
    expect(firstHalfSam).toBeGreaterThanOrEqual(1);
    expect(firstHalfSam).toBeLessThanOrEqual(4);
  });
});

describe("filters and modes", () => {
  const all = [item("a", "risky"), item("b", "wholesome"), item("a", "unhinged", { watched_at: "2026-12-01T00:00:00Z" }), item("c", "wholesome")];

  it("hides Risky and watched reels when asked", () => {
    const q = buildQueue(all, { ...opts, hideRisky: true, unwatchedOnly: true });
    expect(q).toEqual(expect.arrayContaining([all[1]!.id, all[3]!.id]));
    expect(q).toHaveLength(2);
  });

  it("plays chronological in drop order", () => {
    expect(buildQueue(all, { ...opts, mode: "chronological" })).toEqual(all.map((r) => r.id));
  });

  it("groups vibe chapters: wholesome first, risky last", () => {
    const q = buildQueue(all, { ...opts, mode: "vibe_chapters" });
    expect(q.slice(0, 2).sort()).toEqual([all[1]!.id, all[3]!.id].sort());
    expect(q.at(-1)).toBe(all[0]!.id);
  });
});

describe("rebuildTail and syncQueue", () => {
  const all = Array.from({ length: 6 }, (_, i) => item(i % 2 ? "a" : "b"));

  it("never reorders what's already been played", () => {
    const q = buildQueue(all, opts);
    const r = rebuildTail(q, 2, all, { ...opts, mode: "chronological" });
    expect(r.slice(0, 3)).toEqual(q.slice(0, 3));
    expect(new Set(r).size).toBe(6);
  });

  it("drops deleted reels, keeps the cursor on the same reel, appends late drops", () => {
    const q = all.map((r) => r.id);
    const late = item("c");
    const remaining = [...all.filter((r) => r.id !== q[0]), late];
    const s = syncQueue(q, 2, remaining, { hideRisky: false });
    expect(s.queue[s.cursor]).toBe(q[2]);
    expect(s.queue.at(-1)).toBe(late.id);
    expect(s.changed).toBe(true);
  });
});
