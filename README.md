# ReelParty

Collect Instagram Reels with friends for months. Watch them all together on one night.

- **Collection:** one link, no accounts, under 5 seconds to drop a Reel from a phone. The vault stays locked, so nobody gets spoiled.
- **Watch night:** a 16:9 TV mode, a phone remote, live emoji reactions, and Mystery Mode ("who dropped this?").

Stack: Next.js (App Router, TypeScript) · Tailwind v4 · Framer Motion · Supabase (Postgres + Realtime Broadcast) · Vercel.

## What's here (Phase 1)

| Path | What it is |
|---|---|
| `supabase/migrations/0001_init.sql` | Full schema. RLS forced on, no client grants; everything goes through server routes. |
| `app/globals.css` | "Warm Matte Cinema" design tokens. |
| `lib/fonts.ts` | Instrument Serif, DM Sans and JetBrains Mono via `next/font`. |
| `scripts/slop-check.mjs` | Fails the build on banned visual patterns and SaaS copy. |

## Build phases

1. Architecture & schema ✔
2. Project setup & core backend
3. Party creation & mobile vault
4. TV watch mode & realtime remote
5. Host admin, health check, recap & deployment
