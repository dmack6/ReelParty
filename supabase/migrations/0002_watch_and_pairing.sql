-- =====================================================================
-- ReelParty — Phase 4/5 additions (supabase/migrations/0002_watch_and_pairing.sql)
-- Run after 0001_init.sql.
-- =====================================================================

-- TV pairing: the TV makes a pending (revoked) screen session and shows a code;
-- the host types the code on their phone, which activates that session.
alter table access_codes
  add column if not exists host_session_id uuid references host_sessions(id) on delete cascade;

-- Reactions arrive in batches from the TV; add them atomically.
create or replace function rp_add_reactions(p_reel_id uuid, p_emoji text, p_n int)
returns void language sql security definer set search_path = public as $$
  insert into reel_reactions (reel_id, emoji, count)
  values (p_reel_id, p_emoji, greatest(0, least(p_n, 500)))
  on conflict (reel_id, emoji) do update set count = reel_reactions.count + excluded.count;
$$;
revoke all on function rp_add_reactions(uuid, text, int) from public, anon, authenticated;
grant execute on function rp_add_reactions(uuid, text, int) to service_role;

-- Health-check queue ordering within a season.
create index if not exists reels_season_health_checked on reels(season_id, health_checked_at nulls first);
