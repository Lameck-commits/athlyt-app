# ATHLYT
## Deploy on Vercel
1. Import the repository into Vercel. The included `vercel.json` builds the Vite client and routes `/api/*` to the Express function.
2. Add `DATABASE_URL`, `SESSION_SECRET` (at least 32 characters), and `GEMINI_API_KEY` in the Vercel project's Environment Variables. `GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`.
3. Apply the database schema once with `DATABASE_URL` set by running `npm run db:push` from a local environment or deployment shell.

## Deploy (any Docker host with Postgres)
1. Set the variables in `.env.example` on the host. SESSION_SECRET: `openssl rand -hex 32`.
2. Run `npm ci && npm run db:push` once with DATABASE_URL set (also after this update).
3. Deploy the Dockerfile behind HTTPS (one reverse proxy).
## Moving data off Replit
`pg_dump "$OLD_URL" > backup.sql`, then `psql "$NEW_URL" < backup.sql`, then `npm run db:push`.
## Android APK
Push to GitHub, then Actions > Build Android APK > Run, entering your live URL.
This is a debug APK for testing; a Play Store release needs a signed build.
## Resetting a tester's password
`DATABASE_URL=... npm run reset-password -- "<account name>" "<new password>"`
## Moderating the feed
`DATABASE_URL=... npm run moderate -- list` (reported posts), `remove <postId>`, `restore <postId>`, `ban <username>`.
A post is hidden for everyone after 3 reports (set REPORT_HIDE_THRESHOLD to change). Anonymous accounts are free to create, so bans are not airtight.
## Install as a web app
Open the site in Chrome on Android over HTTPS: menu > "Add to Home screen" / "Install app".
## Run it on your own computer (Windows, Mac or Linux)
1. Install Node 20+ and have a Postgres database (local, or a free hosted one such as Neon or Supabase).
2. Copy `.env.example` to `.env` and fill in DATABASE_URL, SESSION_SECRET (32+ random characters) and GEMINI_API_KEY.
3. `npm install`, then `npm run db:push`, then `npm run dev` and open http://localhost:5000.
