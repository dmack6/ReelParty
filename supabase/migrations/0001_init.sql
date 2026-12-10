-- =====================================================================
-- ReelParty — Phase 1 schema  (supabase/migrations/0001_init.sql)
-- Postgres 15+ / Supabase
--
-- Access model: NO client ever talks to these tables directly.
-- Every read/write goes through Next.js route handlers using the
-- service_role key. RLS is enabled on every table with ZERO policies,
-- and anon/authenticated grants are revoked, so a leaked anon key or a
-- curious friend with DevTools gets nothing.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- enums ----------------------------------------------------
create type vibe_tag      as enum ('unhinged','wholesome','brainrot','inside_joke','deep_cut','risky');
create type season_status as enum ('collecting','watching','ended','archived');
create type media_kind    as enum ('reel','post','tv');
create type meta_status   as enum ('pending','ok','partial','unavailable');
create type health_status as enum ('unknown','ok','broken','private','unresolved');
create type queue_mode    as enum ('round_robin','vibe_chapters','chronological','shuffle');
create type session_scope as enum ('master','host','screen');   -- host-side sessions
create type code_scope    as enum ('member_link','screen_pair');
create type claim_status  as enum ('pending','approved','denied','expired');
create type activity_kind as enum ('joined','dropped','cosigned');

-- ---------- helpers --------------------------------------------------
create or replace function rp_touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- =====================================================================
-- PARTIES — the long-lived container (friend list survives seasons)
-- =====================================================================
create table parties (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique
                check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-z0-9]{6,}$'),  -- cabin-trip-k9x2mq
  name          text not null check (char_length(name) between 1 and 60),
  cover_emoji   text not null default '🎬' check (char_length(cover_emoji) <= 16),
  theme         text not null default 'obsidian' check (theme ~ '^[a-z_]{1,24}$'),
  timezone      text not null default 'UTC',        -- IANA; used for per-day limits + countdown
  room_pin_hash bytea,                              -- HMAC(pepper, pin); null = no PIN
  nsfw_enabled  boolean not null default false,     -- exposes the 'risky' tag at all
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create trigger parties_touch before update on parties
  for each row execute function rp_touch_updated_at();

-- =====================================================================
-- SEASONS — one collection window + one watch party. "Season 2" = new row.
-- =====================================================================
create table seasons (
  id                 uuid primary key default gen_random_uuid(),
  party_id           uuid not null references parties(id) on delete cascade,
  number             int  not null check (number >= 1),
  title              text check (char_length(title) <= 60),
  status             season_status not null default 'collecting',
  meetup_at          timestamptz,
  vault_mode         boolean not null default true,  -- false = everyone sees everything always
  vault_unlocked_at  timestamptz,                    -- set when host opens the vault / starts watch
  max_per_member     int check (max_per_member is null or max_per_member between 1 and 500),
  max_per_day        int check (max_per_day    is null or max_per_day    between 1 and 50),
  channel_key        text not null default encode(gen_random_bytes(12), 'hex'), -- realtime topic secret
  ctl_secret         text not null default encode(gen_random_bytes(32), 'hex'), -- HMAC key for TV commands
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  archived_at        timestamptz,
  unique (party_id, number)
);
-- exactly one non-archived season per party
create unique index seasons_one_active on seasons(party_id) where status <> 'archived';
create trigger seasons_touch before update on seasons
  for each row execute function rp_touch_updated_at();

-- =====================================================================
-- HOST SESSIONS — master link token, extra host devices, paired TV screens
-- =====================================================================
create table host_sessions (
  id           uuid primary key default gen_random_uuid(),
  party_id     uuid not null references parties(id) on delete cascade,
  scope        session_scope not null,
  token_hash   bytea not null unique,          -- sha256(token); raw token never stored
  label        text check (char_length(label) <= 40),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create unique index host_sessions_one_master on host_sessions(party_id)
  where scope = 'master' and revoked_at is null;

-- =====================================================================
-- MEMBERS — no accounts; identity = (party, normalized display name)
-- =====================================================================
create table members (
  id                uuid primary key default gen_random_uuid(),
  party_id          uuid not null references parties(id) on delete cascade,
  display_name      text not null check (char_length(btrim(display_name)) between 1 and 24),
  name_key          text generated always as
                      (lower(regexp_replace(btrim(display_name), '\s+', ' ', 'g'))) stored,
  avatar_emoji      text not null check (char_length(avatar_emoji) <= 16),
  avatar_color      text not null check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  recovery_pin_hash bytea,                     -- optional personal PIN
  is_host           boolean not null default false,
  created_at        timestamptz not null default now(),
  last_seen_at      timestamptz,
  unique (party_id, name_key)                  -- blocks "Alex" + "alex " duplicates
);
create index members_party on members(party_id);

-- One row per device/browser a member uses. Recovery adds a row; it never
-- invalidates the old phone.
create table member_sessions (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references members(id) on delete cascade,
  token_hash   bytea not null unique,
  label        text check (char_length(label) <= 40),   -- "iPhone · Safari"
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index member_sessions_member on member_sessions(member_id);

-- Short-lived 6-char codes: "link a device" (shown on old phone) and
-- "pair this TV" (shown on TV, typed on host phone).
create table access_codes (
  code_hash   bytea primary key,
  party_id    uuid not null references parties(id) on delete cascade,
  scope       code_scope not null,
  member_id   uuid references members(id) on delete cascade,   -- for member_link
  expires_at  timestamptz not null,
  used_at     timestamptz,
  attempts    int not null default 0,
  created_at  timestamptz not null default now(),
  check (scope <> 'member_link' or member_id is not null)
);
create index access_codes_expiry on access_codes(expires_at) where used_at is null;

-- "I've already joined" with no PIN and no old device → host approves.
create table member_claims (
  id                uuid primary key default gen_random_uuid(),
  party_id          uuid not null references parties(id) on delete cascade,
  member_id         uuid not null references members(id) on delete cascade,
  claim_secret_hash bytea not null unique,   -- requester polls with this
  status            claim_status not null default 'pending',
  requested_at      timestamptz not null default now(),
  resolved_at       timestamptz
);
create index member_claims_pending on member_claims(party_id) where status = 'pending';

-- =====================================================================
-- REELS
-- =====================================================================
create table reels (
  id                     uuid primary key default gen_random_uuid(),
  season_id              uuid not null references seasons(id) on delete cascade,
  party_id               uuid not null references parties(id) on delete cascade,
  member_id              uuid not null references members(id) on delete cascade,

  -- identity of the media
  shortcode              text check (shortcode ~ '^[A-Za-z0-9_-]{5,64}$'),
  share_id               text check (share_id  ~ '^[A-Za-z0-9_-]{5,64}$'), -- unresolved /share/ link
  kind                   media_kind not null default 'reel',
  canonical_url          text not null check (canonical_url ~ '^https://www\.instagram\.com/'),
  raw_input              text not null check (char_length(raw_input) <= 2000),

  -- submitter extras (sanitized server-side)
  vibe                   vibe_tag,
  note                   text check (char_length(note) <= 140),
  dedicated_to_member_id uuid references members(id) on delete set null,
  dedication_text        text check (char_length(dedication_text) <= 40),
  is_risky               boolean generated always as (vibe = 'risky') stored,

  -- best-effort metadata (never blocks submission)
  meta_status            meta_status not null default 'pending',
  creator_handle         text check (char_length(creator_handle) <= 64),
  caption_snippet        text check (char_length(caption_snippet) <= 200),
  thumbnail_url          text,
  meta_fetched_at        timestamptz,

  -- link health (pre-party check + watch-night failures)
  health                 health_status not null default 'unknown',
  health_checked_at      timestamptz,
  health_fail_count      int not null default 0,

  -- watch-night state (persisted so a crash / two-night split resumes)
  watched_at             timestamptz,
  starred_at             timestamptz,        -- Hall of Fame
  flagged_broken_at      timestamptz,

  submitted_at           timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  check (shortcode is not null or share_id is not null)
);
-- dedupe on canonical shortcode within a season (Season 2 may re-use a classic)
create unique index reels_season_shortcode on reels(season_id, shortcode) where shortcode is not null;
create unique index reels_season_share     on reels(season_id, share_id)  where shortcode is null;
create index reels_season_time   on reels(season_id, submitted_at);
create index reels_member_time   on reels(member_id, submitted_at desc);
create index reels_needs_meta    on reels(meta_status) where meta_status = 'pending';
create index reels_health_queue  on reels(season_id, health_checked_at nulls first);
create index reels_hall_of_fame  on reels(season_id) where starred_at is not null;
create trigger reels_touch before update on reels
  for each row execute function rp_touch_updated_at();

create table reel_cosigns (
  reel_id    uuid not null references reels(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, member_id)
);

-- Spoiler-free feed. Holds ONLY who / what kind / vibe / when — never URLs.
create table activity_events (
  id         bigint generated always as identity primary key,
  season_id  uuid not null references seasons(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  kind       activity_kind not null,
  vibe       vibe_tag,
  reel_id    uuid references reels(id) on delete cascade,  -- server-side only; never serialized
  created_at timestamptz not null default now()
);
create index activity_season_time on activity_events(season_id, created_at desc);

-- =====================================================================
-- WATCH PARTY STATE — single authoritative row per season
-- =====================================================================
create table watch_sessions (
  season_id      uuid primary key references seasons(id) on delete cascade,
  queue_mode     queue_mode not null default 'round_robin',
  hide_risky     boolean not null default true,
  unwatched_only boolean not null default true,
  mystery_mode   boolean not null default true,
  shuffle_seed   int not null default floor(random() * 2147483647)::int,
  queue          uuid[] not null default '{}',   -- frozen order; only the unplayed tail is ever rebuilt
  cursor         int not null default 0 check (cursor >= 0),
  revealed       boolean not null default false, -- mystery reveal for the current reel
  qr_visible     boolean not null default true,
  night          int not null default 1,
  version        bigint not null default 0,      -- optimistic concurrency for remote/keyboard races
  started_at     timestamptz,
  updated_at     timestamptz not null default now()
);
create trigger watch_sessions_touch before update on watch_sessions
  for each row execute function rp_touch_updated_at();

-- Aggregated (TV batches flushes every ~10s), not one row per emoji tap.
create table reel_reactions (
  reel_id uuid not null references reels(id) on delete cascade,
  emoji   text not null check (emoji in ('💀','😭','🔥','🚩','🤯')),
  count   int  not null default 0 check (count >= 0),
  primary key (reel_id, emoji)
);

-- Live upvotes from /live; voter_key = member id or anonymous device id.
create table reel_votes (
  reel_id    uuid not null references reels(id) on delete cascade,
  voter_key  text not null check (char_length(voter_key) <= 64),
  created_at timestamptz not null default now(),
  primary key (reel_id, voter_key)
);

-- =====================================================================
-- RATE LIMITING (fixed window, Postgres-backed — no Redis needed)
-- =====================================================================
create table rate_limits (
  bucket       text not null,            -- e.g. 'submit:m:<member_id>', 'pin:ip:<hash>'
  window_start timestamptz not null,
  hits         int not null default 1,
  primary key (bucket, window_start)
);

create or replace function rp_rate_limit(p_bucket text, p_window_s int, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  v_hits int;
begin
  insert into rate_limits(bucket, window_start) values (p_bucket, v_start)
  on conflict (bucket, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;   -- true = allowed
end $$;

-- =====================================================================
-- SUBMIT — atomic dedupe + limits + activity event
-- Returns status: created | duplicate | limit_total | limit_day | season_closed | forbidden
-- =====================================================================
create or replace function rp_submit_reel(
  p_season_id uuid, p_member_id uuid,
  p_shortcode text, p_share_id text, p_kind media_kind,
  p_canonical_url text, p_raw_input text,
  p_vibe vibe_tag, p_note text, p_dedicated_to uuid, p_dedication_text text
) returns table (status text, reel_id uuid, owner_member_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  s       seasons%rowtype;
  v_tz    text;
  v_risky boolean;
  v_n     int;
  v_id    uuid;
  v_owner uuid;
begin
  select * into s from seasons where id = p_season_id;
  if not found or s.status not in ('collecting','watching') then
    return query select 'season_closed', null::uuid, null::uuid; return;
  end if;

  perform 1 from members m where m.id = p_member_id and m.party_id = s.party_id;
  if not found then
    return query select 'forbidden', null::uuid, null::uuid; return;
  end if;

  select p.timezone, p.nsfw_enabled into v_tz, v_risky from parties p where p.id = s.party_id;
  if p_vibe = 'risky' and not v_risky then p_vibe := null; end if;

  -- dedication must point at someone in this party
  if p_dedicated_to is not null then
    perform 1 from members m where m.id = p_dedicated_to and m.party_id = s.party_id;
    if not found then p_dedicated_to := null; end if;
  end if;

  -- serialize this member's submissions so limits can't be raced
  perform pg_advisory_xact_lock(hashtextextended(p_member_id::text, 42));

  select r.id, r.member_id into v_id, v_owner from reels r
   where r.season_id = p_season_id
     and ((p_shortcode is not null and r.shortcode = p_shortcode)
       or (p_shortcode is null and r.shortcode is null and r.share_id = p_share_id));
  if found then
    return query select 'duplicate', v_id, v_owner; return;
  end if;

  if s.max_per_member is not null then
    select count(*) into v_n from reels where season_id = p_season_id and member_id = p_member_id;
    if v_n >= s.max_per_member then
      return query select 'limit_total', null::uuid, null::uuid; return;
    end if;
  end if;

  if s.max_per_day is not null then
    select count(*) into v_n from reels
     where season_id = p_season_id and member_id = p_member_id
       and (submitted_at at time zone v_tz)::date = (now() at time zone v_tz)::date;
    if v_n >= s.max_per_day then
      return query select 'limit_day', null::uuid, null::uuid; return;
    end if;
  end if;

  begin
    insert into reels (season_id, party_id, member_id, shortcode, share_id, kind,
                       canonical_url, raw_input, vibe, note,
                       dedicated_to_member_id, dedication_text)
    values (p_season_id, s.party_id, p_member_id, p_shortcode, p_share_id, p_kind,
            p_canonical_url, p_raw_input, p_vibe, p_note,
            p_dedicated_to, p_dedication_text)
    returning id into v_id;
  exception when unique_violation then
    -- two different friends dropped the same Reel at the same instant
    select r.id, r.member_id into v_id, v_owner from reels r
     where r.season_id = p_season_id and r.shortcode = p_shortcode;
    return query select 'duplicate', v_id, v_owner; return;
  end;

  insert into activity_events (season_id, member_id, kind, vibe, reel_id)
  values (p_season_id, p_member_id, 'dropped', p_vibe, v_id);

  return query select 'created', v_id, p_member_id;
end $$;

-- =====================================================================
-- LOCKDOWN — RLS on, no policies, no grants for client roles
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['parties','seasons','host_sessions','members','member_sessions',
                           'access_codes','member_claims','reels','reel_cosigns',
                           'activity_events','watch_sessions','reel_reactions',
                           'reel_votes','rate_limits']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
end $$;

revoke all on function rp_rate_limit(text,int,int) from public, anon, authenticated;
revoke all on function rp_submit_reel(uuid,uuid,text,text,media_kind,text,text,vibe_tag,text,uuid,text)
  from public, anon, authenticated;
grant execute on function rp_rate_limit(text,int,int) to service_role;
grant execute on function rp_submit_reel(uuid,uuid,text,text,media_kind,text,text,vibe_tag,text,uuid,text)
  to service_role;

-- Housekeeping (called by the daily cron, which also keeps the free project awake)
create or replace function rp_housekeeping() returns void
language sql security definer set search_path = public as $$
  delete from rate_limits    where window_start < now() - interval '2 days';
  delete from access_codes   where expires_at  < now() - interval '1 day';
  update member_claims set status = 'expired', resolved_at = now()
   where status = 'pending' and requested_at < now() - interval '7 days';
$$;
revoke all on function rp_housekeeping() from public, anon, authenticated;
grant execute on function rp_housekeeping() to service_role;
