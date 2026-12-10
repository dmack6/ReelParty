import type { Vibe } from "@/lib/db/types";

export type Badge = "MVP" | "Lurker" | "Certified Brainrot" | "Softie" | "Agent of Chaos" | "Crate Digger" | null;

export interface LeaderRow {
  memberId: string;
  rank: number; // ties share a rank
  count: number;
  badge: Badge;
}

const VIBE_BADGE: Partial<Record<Vibe, Badge>> = {
  brainrot: "Certified Brainrot",
  wholesome: "Softie",
  unhinged: "Agent of Chaos",
  deep_cut: "Crate Digger",
};

/**
 * Rank members by drops. Badges, most specific first:
 *  - MVP: sole leader with at least 3 drops
 *  - Lurker: joined, dropped nothing
 *  - vibe badge: owns the most of a vibe (min 3, and at least half their drops)
 */
export function leaderboard(
  members: { id: string }[],
  facts: { member_id: string; vibe: Vibe | null }[],
): LeaderRow[] {
  const counts = new Map<string, number>(members.map((m) => [m.id, 0]));
  const vibeCounts = new Map<string, Map<Vibe, number>>();
  for (const f of facts) {
    counts.set(f.member_id, (counts.get(f.member_id) ?? 0) + 1);
    if (f.vibe) {
      const vc = vibeCounts.get(f.member_id) ?? new Map<Vibe, number>();
      vc.set(f.vibe, (vc.get(f.vibe) ?? 0) + 1);
      vibeCounts.set(f.member_id, vc);
    }
  }

  // Who leads each vibe outright?
  const vibeLeader = new Map<Vibe, string>();
  for (const vibe of Object.keys(VIBE_BADGE) as Vibe[]) {
    let best: string | null = null;
    let bestN = 0;
    let tie = false;
    for (const [mid, vc] of vibeCounts) {
      const n = vc.get(vibe) ?? 0;
      if (n > bestN) [best, bestN, tie] = [mid, n, false];
      else if (n === bestN && n > 0) tie = true;
    }
    if (best && !tie && bestN >= 3 && bestN * 2 >= (counts.get(best) ?? 0)) vibeLeader.set(vibe, best);
  }

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted[0]?.[1] ?? 0;
  const soleTop = sorted.filter(([, n]) => n === top).length === 1;

  let rank = 0;
  let prev = -1;
  return sorted.map(([memberId, count], i) => {
    if (count !== prev) rank = i + 1;
    prev = count;
    let badge: Badge = null;
    if (count === 0) badge = "Lurker";
    else if (i === 0 && soleTop && count >= 3) badge = "MVP";
    else {
      for (const [vibe, leader] of vibeLeader) if (leader === memberId) badge = VIBE_BADGE[vibe] ?? null;
    }
    return { memberId, rank, count, badge };
  });
}
