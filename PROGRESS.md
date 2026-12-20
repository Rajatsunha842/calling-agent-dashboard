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

## Phase 2: sync from the Google Sheet and ElevenLabs (read only) — IN PROGRESS

Owner's decisions in this phase:

- The sheet is the one the owner confirmed in their Google Drive. Its ID goes only in `.env` (`GOOGLE_SHEET_ID`), never in code.
- Besides the four tabs in the spec, also read the **Calls** and **Payments** tabs. Do not read Do Not Call.
- The build workspace cannot hold the Google service account key, so the sheet layout was inspected through Claude's read-only Google connection (header rows, Settings tab, a few date and status cells). The service account path gets its first real run on the owner's server.

Done:

- Sheet reader (`src/sync/sheet/`): service account login with the read-only permission, one batch read, columns matched by header text, header row found by searching (notes sit above it on some tabs), unknown columns kept under their header text.
- Stores Leads (kept and marked when they leave the sheet), Call Answers (question columns keep the sheet's wording), Follow-ups, Settings (with the sheet's explanations), Calls and Payments.
- Sync runner (`src/sync/run.ts`), background sync every `SYNC_INTERVAL_MINUTES` (default 5) started from `src/instrumentation.ts`, a Sync now button in the header (`POST /api/sync`), and `npm run sync`.
- The first real sync deletes the sample data and marks the database "live". After that `npm run db:seed` refuses to run.
- If a sync fails, the old data stays and the header shows "Could not sync" with the reason and the last good sync time.
- Tests with invented rows that copy the real layout: `npm test` (7 passing).

Still to do in phase 2:

- **ElevenLabs sync.** Blocked: the API key saved for the build workspace is sent in the `Authorization` header and ElevenLabs rejects it. The owner is changing it to the `xi-api-key` header (no prefix) in the cloud environment's Network secrets. Until a read-only request to `/v1/user/subscription` returns 200, nothing can be checked against real data.
  - Endpoints, confirmed from the official SDK (`@elevenlabs/elevenlabs-js` 2.85.0), all GET: `/v1/convai/conversations` (list, paged by cursor), `/v1/convai/conversations/{id}` (transcript, `metadata.charging` with separate LLM and call charges, `metadata.phone_call`, `analysis.data_collection_results`), `/v1/convai/conversations/{id}/audio`, `/v1/convai/agents`, `/v1/convai/agents/{id}`, `/v2/voices`, `/v1/user/subscription`.
  - To decide from real data: how answered, not answered and failed calls are told apart, and whether unanswered calls appear in ElevenLabs at all (the sheet's Calls tab has a `result` column that can fill the gap).
  - The `calls`, `agents` and `voices` tables in `src/db/schema.ts` are still the phase 1 guess and must be adjusted to the real fields.
- Show phase 2 running, then update this file.

## What the real sheet looks like (differs from the spec)

- Extra tabs exist: Summary, Dashboard log, Payments, Calls, Do Not Call, Rules, and dated Leads backups.
- **The spreadsheet's time zone is America/Los_Angeles.** Date cells are stored in that zone, so a time shown in the sheet is about 13.5 hours behind India time. The reader converts using the sheet's own time zone, read at every sync. Changing the sheet's time zone later would shift how old rows are read.
- Leads: header on row 3 as in the spec. `lead_status` also holds CALLBACK, not only HOT, WARM, COLD. `callback_time` is free text such as "4:00 p.m.", not a date. `link_sent` is yes/no and `payment_status` uses values such as none.
- Call Answers: header on row 1. The five question columns have long headers; the reader treats every unrecognised column as a question.
- Follow-ups: header on row 3, columns are `date, name, email, phone, question, type, status, answered_by, answer, lead_id`.
- Settings: title row `setting, value, what it is`. Values are yes/no. It has `call_start_hour` and `call_end_hour`, the calling agent's `agent_id`, and `api_base` (the standard ElevenLabs address).
- Calls: header on row 3: `date_time, lead_id, phone, duration_sec, result` (answered / not answered), the agent's collected fields, `lead_status, callback_time, summary, conversation_id, link_sent, payment_status`.
- Payments: header on row 1: `created, link_id, phone, amount_rs, status, paid_at, ...`.

## Open questions

- Which hosting service to use for the online version. Not needed until the end.
- **Callbacks due today and overdue** (Overview, phase 3): `callback_time` in the sheet is free text, so "due" cannot be worked out reliably. Ask the owner in phase 3 how to handle it.
- Credits in rupees needs the plan price and the credits included in the plan. Ask in phase 3.
- Resolved: calling hours are the `call_start_hour` and `call_end_hour` settings. The Paid step can use the Payments tab.

## Notes for the next session

- This Next.js version differs from older ones: read `AGENTS.md` and the docs in `node_modules/next/dist/docs/` before changing framework code. Middleware is now `src/proxy.ts`. Cache Components are switched off in `next.config.ts` because every page is private and live.
- `ui.shadcn.com` is blocked in the build workspace, so the shadcn CLI does not work there.
- In the build workspace Node needs `NODE_USE_ENV_PROXY=1` to reach the internet, and the ElevenLabs key is added by the workspace's proxy: send no key header from code there.
- The settings in the real sheet contain phone numbers and an email address. Never copy them into code, tests, sample data or these notes.
- Sample phone numbers use the prefix `91 55555`, which no real Indian mobile number has. The CSV phone check in phase 6 will treat them as invalid; that is expected.
