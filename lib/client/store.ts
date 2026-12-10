"use client";

// Per-browser memory. The server's httpOnly cookie is the real identity; this is a
// mirror (sent as a header if the cookie ever goes missing) plus the list of parties
// this browser has joined, for the home screen and the Android share target.
// Storage can be unavailable or wiped, so every access is guarded.

export interface KnownParty {
  slug: string;
  name: string;
  emoji: string;
  memberToken?: string;
  hostToken?: string;
  lastSeen: number;
}

const KEY = "reelparty:v1";

function read(): Record<string, KnownParty> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, KnownParty>) : {};
  } catch {
    return {};
  }
}

function write(all: Record<string, KnownParty>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode or full: the cookie still works */
  }
}

export const getParty = (slug: string): KnownParty | null => read()[slug] ?? null;

export function rememberParty(p: Partial<KnownParty> & { slug: string }) {
  const all = read();
  const prev = all[p.slug];
  all[p.slug] = {
    name: "",
    emoji: "🎬",
    ...prev,
    ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)),
    lastSeen: Date.now(),
  } as KnownParty;
  write(all);
}

export function forgetParty(slug: string) {
  const all = read();
  delete all[slug];
  write(all);
}

export const knownParties = (): KnownParty[] => Object.values(read()).sort((a, b) => b.lastSeen - a.lastSeen);
