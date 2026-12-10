# Deploying ReelParty

Free tier all the way: Supabase (database + realtime) and Vercel (hosting + daily cron). About 15 minutes.

## 1. Supabase

1. Go to [supabase.com](https://supabase.com) → **New project**. Any name, any region near your friends, save the database password somewhere (you won't need it for this app).
2. When it's ready: **SQL Editor → New query**. Paste all of `supabase/migrations/0001_init.sql`, click **Run**. You should see "Success. No rows returned".
3. New query again. Paste all of `supabase/migrations/0002_watch_and_pairing.sql`, **Run**.
4. **Project Settings → API Keys** (older projects: **Project Settings → API**). Copy three things:
   - **Project URL** (`https://abcd1234.supabase.co`)
   - **Publishable key** (`sb_publishable_...`) or the legacy **anon** key
   - **Secret key** (`sb_secret_...`) or the legacy **service_role** key

Realtime Broadcast is on by default; nothing to enable.

## 2. Vercel

1. [vercel.com](https://vercel.com) → **Add New → Project** → import `dmack6/ReelParty`. Framework is detected as Next.js; leave the build settings alone.
2. Before the first deploy (or after, under **Settings → Environment Variables**), add:

| Key | Value | Sensitive |
|---|---|---|
| `SUPABASE_URL` | Project URL | no |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret / service_role key | **yes** |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL again | no |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable / anon key | no |
| `PIN_PEPPER` | 32+ random characters you make up | **yes** |
| `CRON_SECRET` | different 32+ random characters | **yes** |

   - Apply them to **Production** and **Preview**.
   - Random values: `openssl rand -base64 32`, or any password generator.
   - Never put the secret key in a `NEXT_PUBLIC_` variable.
   - Don't change `PIN_PEPPER` later: every room PIN and personal PIN stops working.
3. **Deploy.** If you added variables after the first deploy, redeploy (Deployments → ⋯ → Redeploy) so the build picks up the `NEXT_PUBLIC_` ones.

## 3. Check it

Open `https://<your-app>.vercel.app/api/health`.

- `"healthy": true` → done.
- `"database": "migration_missing"` → run the SQL file named in `detail`.
- `"database": "unreachable"` → the URL or secret key is wrong.
- `problems` lists any variable that's missing or too short (names only, never values).

The daily cron (`vercel.json`) starts on its own. It keeps the free Supabase project from pausing during quiet weeks; you can see its runs under **Settings → Cron Jobs**.

## 4. Smoke test (5 minutes, two phones)

1. Phone A: open the site → **Start a party**, keep "I'm playing too" on. Copy the invite and **save the host link**.
2. Phone B: open the invite → join.
3. Both: Instagram → Share → Copy link → back in the app → **Paste a Reel** → **Lock it in**. Each phone should see the other's drop only as a count and a feed line.
4. Laptop: open the host link once, then Host → **TV mode**. Phone A: Host → **Remote**.
5. Open the vault (it asks twice), press → on the laptop or Next on the remote. Scan the QR with phone B and send reactions.
6. Remote → **End the party** → everyone gets **Reel Wrapped**.

## The night before

- Admin → **Run health check**. Owners of dead Reels see a "swap it" note in My drops; you only see counts.
- Admin → set or confirm the **watch night** time.
- Plug the laptop into the TV, open TV mode, **F** for fullscreen, then each Reel needs one click on ▶ (Instagram doesn't allow autoplay). The play button stays in the same spot, so it's one click without aiming.

## Custom domain (optional)

Vercel → **Settings → Domains**. Nothing in the app hardcodes the domain.

## Costs and limits

Comfortably inside both free tiers for a friend group: a few hundred Reels, a dozen people, one live night. Supabase's free plan pauses projects with no activity for 7 days; the daily cron prevents that as long as `CRON_SECRET` is set.
