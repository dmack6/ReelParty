import type { Vibe } from "@/lib/db/types";

export const VIBE_LABEL: Record<Vibe, string> = {
  unhinged: "Unhinged",
  wholesome: "Wholesome",
  brainrot: "Brainrot",
  inside_joke: "Inside Joke",
  deep_cut: "Deep Cut",
  risky: "Risky",
};

/** "an Unhinged one" / "an Inside Joke" — for the spoiler-free feed. */
export function vibePhrase(v: Vibe | null): string {
  if (!v) return "a Reel";
  const label = VIBE_LABEL[v];
  return `${/^[AEIOU]/.test(label) ? "an" : "a"} ${label} one`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export interface Countdown {
  past: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function countdown(targetIso: string, now = Date.now()): Countdown {
  const diff = new Date(targetIso).getTime() - now;
  const past = diff <= 0;
  const t = Math.abs(Math.floor(diff / 1000));
  return {
    past,
    days: Math.floor(t / 86400),
    hours: Math.floor((t % 86400) / 3600),
    minutes: Math.floor((t % 3600) / 60),
    seconds: t % 60,
  };
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function meetupLabel(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The group-chat status line. Deadpan, short, one emoji. */
export function hypeLine(args: { name: string; total: number; meetupAt: string | null; inviteUrl: string; now?: number }) {
  const { name, total, meetupAt, inviteUrl } = args;
  const reels = total === 1 ? "1 Reel" : `${total} Reels`;
  let when = "";
  if (meetupAt) {
    const c = countdown(meetupAt, args.now);
    if (!c.past) when = c.days >= 1 ? ` ${c.days} ${c.days === 1 ? "day" : "days"} until watch night.` : " Watch night is today.";
  }
  const lead = total === 0 ? `${name}: vault's empty.` : `🔥 ${reels} in the ${name} vault.`;
  return `${lead}${when} Drop yours: ${inviteUrl}`;
}
