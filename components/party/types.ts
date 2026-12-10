import type { MemberPublic } from "@/lib/vault/dto";

export type { MemberPublic, OwnReel, VaultDashboard, ActivityItem } from "@/lib/vault/dto";
export type { LeaderRow } from "@/lib/vault/leaderboard";

export interface Shell {
  party: { slug: string; name: string; emoji: string; theme: string; nsfwEnabled: boolean };
  season: { number: number; status: string; meetupAt: string | null };
  pinRequired: boolean;
  me: MemberPublic | null;
  host: { scope: "master" | "host" | "screen" } | null;
  members: MemberPublic[] | null;
}

export interface SessionResponse {
  member: MemberPublic;
  token: string;
}
