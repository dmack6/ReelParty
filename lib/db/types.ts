// Hand-written row types mirroring supabase/migrations/0001_init.sql.
// Swap for `supabase gen types` output once the project is linked.

export const VIBES = ["unhinged", "wholesome", "brainrot", "inside_joke", "deep_cut", "risky"] as const;
export type Vibe = (typeof VIBES)[number];

export type SeasonStatus = "collecting" | "watching" | "ended" | "archived";
export type MediaKind = "reel" | "post" | "tv";
export type MetaStatus = "pending" | "ok" | "partial" | "unavailable";
export type HealthStatus = "unknown" | "ok" | "broken" | "private" | "unresolved";

export interface PartyRow {
  id: string;
  slug: string;
  name: string;
  cover_emoji: string;
  theme: string;
  timezone: string;
  room_pin_hash: string | null;
  nsfw_enabled: boolean;
  created_at: string;
  deleted_at: string | null;
}

export interface SeasonRow {
  id: string;
  party_id: string;
  number: number;
  title: string | null;
  status: SeasonStatus;
  meetup_at: string | null;
  vault_mode: boolean;
  vault_unlocked_at: string | null;
  max_per_member: number | null;
  max_per_day: number | null;
  channel_key: string;
  ctl_secret: string;
  created_at: string;
}

export interface MemberRow {
  id: string;
  party_id: string;
  display_name: string;
  name_key: string;
  avatar_emoji: string;
  avatar_color: string;
  recovery_pin_hash: string | null;
  is_host: boolean;
  created_at: string;
  last_seen_at: string | null;
}

export interface ReelRow {
  id: string;
  season_id: string;
  party_id: string;
  member_id: string;
  shortcode: string | null;
  share_id: string | null;
  kind: MediaKind;
  canonical_url: string;
  raw_input: string;
  vibe: Vibe | null;
  note: string | null;
  dedicated_to_member_id: string | null;
  dedication_text: string | null;
  is_risky: boolean;
  meta_status: MetaStatus;
  creator_handle: string | null;
  caption_snippet: string | null;
  thumbnail_url: string | null;
  health: HealthStatus;
  watched_at: string | null;
  starred_at: string | null;
  submitted_at: string;
}

export interface ActivityRow {
  id: number;
  season_id: string;
  member_id: string;
  kind: "joined" | "dropped" | "cosigned";
  vibe: Vibe | null;
  created_at: string;
}
