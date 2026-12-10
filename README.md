# ReelParty

Collect Instagram Reels with friends for months. Watch them all together in one night.

- **Collection:** one link, no accounts, under 5 seconds to drop a Reel from a phone. The vault stays locked, so nobody gets spoiled, the host included.
- **Watch night:** a 16:9 TV mode, a phone remote, live emoji reactions, and Mystery Mode ("who dropped this?").

Stack: Next.js 16 (App Router, TypeScript) · Tailwind v4 · Supabase (Postgres + Realtime Broadcast) · Vercel.

## Build phases

1. Architecture & schema ✔
2. Project setup & core backend ✔
3. Party creation & mobile vault ✔
4. TV watch mode & realtime remote ✔
5. Host admin, health check, recap & deployment guide ✔

**Deploying:** see [docs/DEPLOY.md](docs/DEPLOY.md).

## Setup

### 1. Supabase
1. Create a project at supabase.com (free tier is fine).
2. **SQL Editor → New query**, paste all of `supabase/migrations/0001_init.sql`, run it. Then do the same with `0002_watch_and_pairing.sql`.
3. **Project Settings → API Keys** (or **API**): copy the project URL, the anon/publishable key and the service_role/secret key.

### 2. Vercel
Import the repo, then add these under **Settings → Environment Variables** (see `.env.example`):

| Name | Value | Sensitive? |
|---|---|---|
| `SUPABASE_URL` | `https://<ref>.supabase.co` | no |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key or `sb_secret_...` | **yes** |
| `NEXT_PUBLIC_SUPABASE_URL` | same URL again | no |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key or `sb_publishable_...` | no |
| `PIN_PEPPER` | 32+ random characters you make up | **yes** |
| `CRON_SECRET` | 32+ random characters you make up | **yes** |

Generate a random value: `openssl rand -base64 32`, or any password generator.

### 3. Check it
Open `https://<your-app>.vercel.app/api/health`. `"healthy": true` means every variable is set and the database is reachable with the migration applied.

### Local dev
```bash
cp .env.example .env.local   # fill it in
npm install
npm run dev
npm run check                # typecheck + tests + slop check
```

## How spoilers are prevented

- The browser never talks to the database. Every table has row-level security forced on with no policies, and the client roles have no grants. All reads go through server routes using the service key.
- `lib/vault/dto.ts` is the only place reel data is shaped for the browser. While the vault is locked you get your own drops in full and everyone else's only as counts, leaderboard numbers and a spoiler-free activity feed. `tests/vault.test.ts` fails if a locked dashboard contains anyone else's URL, shortcode, note, caption, thumbnail or dedication.
- The host plays too, so the host gets the same locked view.
- "Already in" names the submitter only when Mystery Mode is off; otherwise it says "someone got there first".

## API (Phase 2)

All under `/api/parties/[slug]`. Identity is an httpOnly cookie, with the same token accepted as an `x-rp-member` / `x-rp-host` header.

| Method & path | Who | What |
|---|---|---|
| `POST /api/parties` | anyone | Create a party (+ optional host player). Returns invite and host links. |
| `GET /` | anyone | Join-screen shell. Member list hidden behind the room PIN. |
| `POST /join` | anyone (+ room PIN) | Join with name, emoji, color, optional personal PIN. |
| `POST /host/claim` | host link holder | Swap the `?host=` token for a cookie. |
| `POST /resolve` | member | Validate + canonicalize a pasted link; say if it's already in. Writes nothing. |
| `GET /vault` | member / host | Dashboard: countdown data, meter, leaderboard, feed, My Drops. |
| `POST /reels` | member | Drop a Reel (dedupe, limits, metadata fetched afterwards). |
| `GET /reels?scope=mine\|all` | member | Your drops; `all` only once the vault is open to everyone. |
| `PATCH / DELETE /reels/[id]` | owner | Edit vibe/note/dedication, or delete. |
| `POST / DELETE /reels/[id]/cosign` | member | +1 someone else's drop. |
| `PUT /recover/code` · `POST /recover/code` | member · new device | Link a device with a 6-character code. |
| `POST /recover/pin` | anyone | Sign back in with a personal PIN. |
| `POST /recover/claim` · `GET ?secret=` | anyone | Ask the host to let you back in, then poll. |
| `GET / POST /admin/claims` | host | List and approve/deny those requests. |
| `PUT /me/pin` | member | Set or clear your personal PIN. |
| `GET /api/cron/keepalive` | Vercel cron | Daily: keeps Supabase awake, housekeeping, retries metadata. |
| `GET /api/health` | anyone | Setup check (booleans only, never values). |

## Screens (Phase 3)

| Route | What |
|---|---|
| `/` | Start a party, paste an invite link, your parties on this device |
| `/create` | Party name, cover, watch night, "I'm playing too", PIN / limits / vault mode / Risky tag |
| `/p/[slug]` | Join (or get back in), then the vault: countdown, meter, leaderboard, spoiler-free feed, group-chat line, My drops, Paste a Reel |
| `/p/[slug]?add=<url>` | Opens the add sheet prefilled (iOS Shortcut target) |
| `/share` | Android share target: Instagram → Share → ReelParty |
| `/p/[slug]/calendar.ics` | Watch-night calendar invite |
| `/manifest.webmanifest`, `/p/[slug]/manifest.webmanifest` | PWA manifests (party version opens straight into that party) |

## Watch night (Phase 4)

| Route | Who | What |
|---|---|---|
| `/p/[slug]/watch` | laptop on the TV (host link or paired with a code) | 16:9 theater. Two confirmations to open the vault, extra warning if it's before the scheduled time |
| `/p/[slug]/remote` | host's phone | Next / Back / Reveal / Star / Broken, mystery, QR, order, end the party |
| `/p/[slug]/live` | guests (scan the QR) | Emoji reactions that float up the TV, upvote what's playing |

Keys on the TV: → or Space next · ← back · R reveal · S star · F fullscreen · Q QR · M mystery.

- **Queue orders:** Fair mix (round robin, no back-to-back where possible), Vibe chapters, Time capsule, Shuffle. Seeded, so a crash rebuilds the same order; Hide Risky and Unwatched only (for night two).
- **State** lives in Postgres (`watch_sessions`, versioned), so a crash or a two-night party resumes where it stopped.
- **Realtime:** the server broadcasts only "state changed, version N"; every screen refetches through the API, which checks who's asking. Reactions go phone → TV directly and the TV saves counts every 10 s. Without the `NEXT_PUBLIC_` variables everything still works by polling, minus reactions.
- **Instagram embeds:** direct `/embed/` iframes, current + next preloaded, old one unmounted so its audio stops. A Reel Instagram deleted shows a fallback card with a QR to open it on a phone and a 30-second act-it-out timer.

## After the party (Phase 5)

| Route | What |
|---|---|
| `/p/[slug]/admin` | TV pairing, link health check (counts only), settings, people, backup (CSV/JSON, asks first), end/reopen, Season 2, new host link |
| `/p/[slug]/recap` | Reel Wrapped: totals, top dropper, most reacted, most upvoted, Hall of Fame, vibes, everyone, the whole vault as a tracklist. Past seasons via `?season=N` |

## Repo map

```
app/api/…               route handlers (above)
lib/auth/               tokens, PIN hashing, sessions, room-PIN gate
lib/instagram/          parse (pure) · resolve /share/ links · oEmbed metadata · refresh job
lib/vault/              dto (the spoiler boundary) · queries · leaderboard + badges
lib/reels/              link preparation, duplicate messaging, input validation
lib/queue/              watch-night ordering (pure, seeded, tested)
lib/watch/              watch state for the TV and guest phones
lib/realtime/           server broadcast helper
lib/recap.ts            Reel Wrapped data
components/watch/       TV, stage (embeds), remote, live, QR, open-the-vault confirmation
components/admin/       admin page
components/recap/       recap page
docs/DEPLOY.md          deployment + smoke test
lib/db/                 service client, row types
supabase/migrations/    schema
scripts/slop-check.mjs  design-rule enforcement
tests/                  vitest
```
