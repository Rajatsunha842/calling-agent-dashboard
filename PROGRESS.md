# Progress

Read this with DASHBOARD_SPEC.md at the start of every session.

## Owner's decisions so far

- **Where it runs:** online, opened from anywhere (needs a server with a permanent disk).
- **Login:** one password shared by a small team. The dashboard cannot tell who changed what.
- **Code storage:** a new private GitHub repo named `calling-agent-dashboard`. NOT created yet: the owner's GitHub account was not connected to Claude when phase 1 was built.

## Phase 1: setup, login, layout, database, sample data — DONE

- Next.js 16 (App Router), TypeScript, Tailwind 4, hand-written shadcn/ui components, Recharts installed (first used in phase 3).
- Password login: `DASHBOARD_PASSWORD` and `SESSION_SECRET` in `.env`, signed httpOnly cookie valid for 7 days, wrong-password limit of 8 tries per 15 minutes. Every page and `/api` route is locked by `src/proxy.ts`, and the dashboard layout checks again.
- Left sidebar with the six pages, a drawer menu on phones, light and dark mode.
- Header shows a "Sample data" badge now and will show "Last synced ..." once real syncs run.
- SQLite database through Drizzle with tables for leads, call answers, follow-ups, sheet settings, agents, voices, calls (with transcripts), sync runs and app config.
- `npm run db:seed` loads invented data: 320 leads, 386 calls, 161 call answers, 14 follow-ups, 2 agents, 12 voices. It refuses to overwrite real data.
- Each page is a shell that shows what is stored and what the page will contain. Loading, error and not-found states exist.
- `npm run demo` (sample data) and `npm run live` (real use) start everything with one command.
- README, `.env.example` and this file.

Checked in a browser: wrong password is refused, correct password logs in and returns to the page asked for, all six pages load, the phone menu works, dark mode works, logging out locks the pages again, `/api/*` answers 401 when logged out. Production build, type-check and lint pass.

## Next: phase 2, sync from the Google Sheet and ElevenLabs (read only)

Needed from the owner before it can start:

1. ElevenLabs API key, the Google Sheet ID and a Google service account, entered through the secure form, never in chat.
2. Approval for the build workspace to reach `api.elevenlabs.io` (it is blocked at the moment).

To do in phase 2:

- Check the current ElevenLabs and Google Sheets API docs for exact endpoints and fields. The table columns in `src/db/schema.ts` for calls, agents and voices are a first guess and must be adjusted to what the API really returns.
- Read header rows by name (Leads and Follow-ups headers are on row 3).
- Sync job every few minutes and on demand, recorded in `sync_runs`.

## Open questions

- Which hosting service to use for the online version. Not needed until the end.
- The spec lists "calling hours" among the editable call settings, but the Settings tab keys it lists do not include one. To be checked against the real sheet in phase 2 and asked before phase 6.
- How the "Paid" step of the funnel is recognised (which `payment_status` values). To be checked against the real sheet in phase 2.
- Credits in rupees needs the plan price and the credits included in the plan. Asked in phase 3.

## Notes for the next session

- This Next.js version differs from older ones: read `AGENTS.md` and the docs in `node_modules/next/dist/docs/` before changing framework code. Middleware is now `src/proxy.ts`. Cache Components are switched off in `next.config.ts` because every page is private and live.
- `ui.shadcn.com` is blocked in the build workspace, so the shadcn CLI does not work there.
- Sample phone numbers use the prefix `91 55555`, which no real Indian mobile number has. The CSV phone check in phase 6 will treat them as invalid; that is expected.
