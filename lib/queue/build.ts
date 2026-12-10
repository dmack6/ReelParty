// Watch-night queue ordering. Pure and seeded: the same reels + seed always give
// the same order, so a crashed laptop or a second night rebuilds exactly.

import type { Vibe } from "@/lib/db/types";

export type QueueMode = "round_robin" | "vibe_chapters" | "chronological" | "shuffle";

export interface QueueItem {
  id: string;
  member_id: string;
  vibe: Vibe | null;
  submitted_at: string;
  is_risky: boolean;
  watched_at: string | null;
}

export interface QueueOptions {
  mode: QueueMode;
  seed: number;
  hideRisky: boolean;
  unwatchedOnly: boolean;
}

/** Small, fast, seedable PRNG (mulberry32). Returns floats in [0, 1). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const byTime = (a: QueueItem, b: QueueItem) => a.submitted_at.localeCompare(b.submitted_at) || a.id.localeCompare(b.id);

/**
 * Fair interleave. Each person's drops are spread evenly across the night
 * (item i of n sits at position (i + offset) / n, offset random per person),
 * then a repair pass breaks up any back-to-back runs from the same person.
 * Fair even when one friend dropped 30 and another dropped 3.
 */
export function roundRobin(items: QueueItem[], rand: () => number): QueueItem[] {
  const groups = new Map<string, QueueItem[]>();
  for (const it of [...items].sort(byTime)) {
    const g = groups.get(it.member_id) ?? [];
    g.push(it);
    groups.set(it.member_id, g);
  }
  const placed: { pos: number; tie: number; item: QueueItem }[] = [];
  for (const g of [...groups.keys()].sort()) {
    const list = shuffle(groups.get(g)!, rand);
    const offset = rand();
    list.forEach((item, i) => placed.push({ pos: (i + offset) / list.length, tie: rand(), item }));
  }
  const order = placed.sort((a, b) => a.pos - b.pos || a.tie - b.tie).map((p) => p.item);
  return breakRuns(order);
}

/** Swap later items forward so the same person never plays twice in a row, when that's possible. */
export function breakRuns(order: QueueItem[]): QueueItem[] {
  const a = order.slice();
  for (let i = 1; i < a.length; i++) {
    if (a[i]!.member_id !== a[i - 1]!.member_id) continue;
    let j = i + 1;
    while (j < a.length && a[j]!.member_id === a[i - 1]!.member_id) j++;
    if (j < a.length) {
      const [moved] = a.splice(j, 1);
      a.splice(i, 0, moved!);
    }
  }
  return a;
}

// Ease in, peak in the middle, end on the chaos.
export const CHAPTER_ORDER: (Vibe | null)[] = ["wholesome", "deep_cut", "inside_joke", null, "brainrot", "unhinged", "risky"];

export function buildQueue(all: QueueItem[], opts: QueueOptions): string[] {
  let items = all.filter((r) => !(opts.hideRisky && r.is_risky) && !(opts.unwatchedOnly && r.watched_at));
  const rand = rng(opts.seed);
  switch (opts.mode) {
    case "chronological":
      items = items.sort(byTime);
      break;
    case "shuffle":
      items = shuffle(items.sort(byTime), rand);
      break;
    case "vibe_chapters": {
      const out: QueueItem[] = [];
      for (const v of CHAPTER_ORDER) out.push(...roundRobin(items.filter((r) => r.vibe === v), rand));
      items = out;
      break;
    }
    default:
      items = roundRobin(items, rand);
  }
  return items.map((r) => r.id);
}

/**
 * Keep what's already been played (queue[0..cursor]) and rebuild only the tail,
 * e.g. after a mode change mid-party. Reels dropped during the party join the tail.
 */
export function rebuildTail(queue: string[], cursor: number, all: QueueItem[], opts: QueueOptions): string[] {
  const head = queue.slice(0, Math.min(cursor + 1, queue.length));
  const headSet = new Set(head);
  const tail = buildQueue(all.filter((r) => !headSet.has(r.id)), opts);
  return [...head, ...tail];
}

/**
 * Reconcile a stored queue with the reels that exist now: drop deleted ones
 * (shifting the cursor if needed) and append late drops that pass the filters.
 */
export function syncQueue(
  queue: string[],
  cursor: number,
  all: QueueItem[],
  opts: Pick<QueueOptions, "hideRisky">,
): { queue: string[]; cursor: number; changed: boolean } {
  const exists = new Map(all.map((r) => [r.id, r]));
  let newCursor = cursor;
  const kept: string[] = [];
  queue.forEach((id, i) => {
    if (exists.has(id)) kept.push(id);
    else if (i < cursor) newCursor--;
  });
  const inQueue = new Set(kept);
  const late = all
    .filter((r) => !inQueue.has(r.id) && !r.watched_at && !(opts.hideRisky && r.is_risky))
    .sort(byTime)
    .map((r) => r.id);
  const next = [...kept, ...late];
  newCursor = Math.max(0, Math.min(newCursor, next.length));
  return { queue: next, cursor: newCursor, changed: next.length !== queue.length || newCursor !== cursor || late.length > 0 };
}
