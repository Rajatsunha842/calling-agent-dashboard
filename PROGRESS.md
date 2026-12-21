# Progress

Read this with DASHBOARD_SPEC.md at the start of every session.

## Owner's decisions so far

- **Where it runs:** online, opened from anywhere (needs a server with a permanent disk).
- **Login:** one password shared by a small team. The dashboard cannot tell who changed what.
- **Code storage:** the owner's GitHub repo `calling-agent-dashboard`, default branch `main`, pushed directly with no pull requests. The owner created it as PUBLIC (the earlier answer was private), so nothing personal may ever be committed.

## Phase 1: setup, login, layout, database, sample data — DONE

- Next.js 16 (App Router), TypeScript, Tailwind 4, hand-written shadcn/ui components, Recharts installed (first used in phase 3).
- Password login: `DASHBOARD_PASSWORD` and `SESSION_SECRET` in `.env`, signed httpOnly cookie valid for 7 days, wrong-password limit of 8 tries per 15 minutes. Every page and `/api` route is locked by `src/proxy.ts`, and the dashboard layout checks again.
- Left sidebar with the six pages, a drawer menu on phones, light and dark mode.
- Header shows a "Sample data" badge now and will show "Last synced ..." once real syncs run.
- SQLite database through Drizzle with tables for leads, call answers, follow-ups, sheet settings, agents, voices, calls (with transcripts), sync runs and app config.
- `npm run db:seed` loads invented data (320 leads, about 370 calls, payments, 2 agents, 12 voices). It refuses to overwrite real data.
- Each page is a shell that shows what is stored and what the page will contain. Loading, error and not-found states exist.
- `npm run demo` (sample data) and `npm run live` (real use) start everything with one command.
- README, `.env.example` and this file.

Checked in a browser: wrong password is refused, correct password logs in and returns to the page asked for, all six pages load, the phone menu works, dark mode works, logging out locks the pages again, `/api/*` answers 401 when logged out. Production build, type-check and lint pass.

## Phase 2: sync from the Google Sheet and ElevenLabs (read only) — BUILT, NOT YET RUN ON REAL KEYS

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

- ElevenLabs reader (`src/sync/elevenlabs/`). It can only send GET requests. It stores:
  - the plan and credits (`/v1/user/subscription`);
  - every agent with its prompt, first message, voice, language and full settings (`/v1/convai/agents`, `/v1/convai/agents/{id}`);
  - every voice (`/v2/voices`), keeping the dashboard's own favourites mark;
  - every call from the list (`/v1/convai/conversations`), and for finished calls the details (`/v1/convai/conversations/{id}`): transcript, summary, collected answers, evaluation results, and credits split into voice call and language model.
- The first sync reads the whole call history. Later syncs stop as soon as a page of the list holds nothing new. At most 400 call details are fetched per sync; a backlog is worked off over the next syncs.
- Tests with invented records in the real API layout (10 tests passing in total).

**Not verified on real data from inside the build workspace.** Neither sync has run with the owner's own keys:

- Google: the service account key cannot be held in the build workspace.
- ElevenLabs: the key saved for the workspace is sent in the `Authorization` header, which ElevenLabs rejects (it needs `xi-api-key`). Two tries with the secure form did not change that. The owner chose to go on without it.
- Field names and layouts were instead checked through Claude's read-only Google and ElevenLabs connections, and both error paths (refused Google login, refused ElevenLabs key) were run for real.
- **First thing to do on the owner's server:** fill in `.env`, run `npm run sync`, and read the result lines. Fix any mismatch before trusting the numbers.

Audio is not synced. Recordings are fetched on demand and cached in phase 4 (`GET /v1/convai/conversations/{id}/audio`).

## What the real ElevenLabs data looks like

- Two agents exist; one is live and makes all the calls, about 900 calls in a week.
- Calls arrive by SIP trunk. Most are outbound, a few are inbound (people calling back).
- **A call nobody picks up stays in status `initiated` for good**, with duration 0 and cost 0. Some are `failed`. Answered calls are `done` with `metadata.phone_call.call_result = "answered"`.
- The dashboard's reading (`deriveOutcome` in `src/sync/elevenlabs/map.ts`): `failed` is failed; a phone result of answered is answered; voicemail, busy and no_answer count as not answered; a `done` call without a phone result is answered only if it has a duration and messages; a call still `initiated` after 15 minutes is not answered.
- Credits: `metadata.cost` is the total, with `metadata.charging.llm_charge` and `call_charge` as the split. The voice call is by far the larger part.
- Data collection fields include `lead_status`, `callback_time`, `do_not_call`, `followup_questions`, `income_goal`, `income_now`, `industry`, `objection`, `qualifier`, `reached_person` and others. They are stored as field id to value.
- Calls carry no lead id. A call is linked to a lead by the lead's `conversation_id` or by phone number (stored as digits only).
- The plan reports credits as `character_count` and `character_limit`.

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
- **"Calls completed"** (Overview tile, phase 3): the spec does not say what counts as completed. Candidates: the agent ended the call itself, or ElevenLabs marked it successful. Ask the owner.
- **Inbound calls**: decide in phase 3 whether they count in "calls placed" and pickup rate. Ask the owner.
- **Callbacks due today and overdue** (Overview, phase 3): `callback_time` in the sheet is free text, so "due" cannot be worked out reliably. Ask the owner in phase 3 how to handle it.
- Credits in rupees needs the plan price and the credits included in the plan. Ask in phase 3.
- Resolved: calling hours are the `call_start_hour` and `call_end_hour` settings. The Paid step can use the Payments tab.

## Notes for the next session

- This Next.js version differs from older ones: read `AGENTS.md` and the docs in `node_modules/next/dist/docs/` before changing framework code. Middleware is now `src/proxy.ts`. Cache Components are switched off in `next.config.ts` because every page is private and live.
- `ui.shadcn.com` is blocked in the build workspace, so the shadcn CLI does not work there.
- In the build workspace Node needs `NODE_USE_ENV_PROXY=1` to reach the internet, and the ElevenLabs key is added by the workspace's proxy: send no key header from code there.
- The settings in the real sheet contain phone numbers and an email address. Never copy them into code, tests, sample data or these notes.
- Sample phone numbers use the prefix `91 55555`, which no real Indian mobile number has. The CSV phone check in phase 6 will treat them as invalid; that is expected.

## Phase 3: Overview page (DONE, shown on sample data)

Built: `src/lib/range.ts`, `src/lib/format.ts`, `src/lib/overview.ts`, `src/lib/overview-actions.ts`,
`src/components/overview/*`, `src/app/(dashboard)/page.tsx`.

Owner's decisions for this page:
- "Completed" = an answered call that recorded a lead status.
- Inbound calls are shown separately (a note on the Calls placed tile); all tiles and charts count outbound calls only. Credits include every call.
- Callbacks are listed with the callback text exactly as written, oldest first, with no due or overdue labels.

How the numbers are defined:
- Pickup rate = answered / (placed minus still ringing).
- HOT, WARM, COLD = distinct people (by phone), using their latest call in the period that recorded a lead status.
- Credits left = plan limit minus used, for the billing period (not the chosen date range).
- Rupees = plan price (saved in `app_config.plan_price_inr`, entered on the page) divided by the plan's credit limit, times credits.
- Funnel: leads in sheet now, then people dialed, answered, WARM or better, HOT in the period, then people with a paid row in the Payments tab in the period.
- Queue counts are the Leads tab as it stands now, by `status`.
- Days and hours are India time. Filters live in the address: `range` (today, 7d, 30d, custom), `from`, `to`, `agent`.

Drill-down links already point at `/calls?from=&to=&agent=&direction=&outcome=&completed=&lead_status=` and
`/leads?status=&lead_status=&lead=&followups=open`. Phase 4 must read these parameters.

Checked in a browser: light, dark, phone (no sideways scroll), plan price save and clear, table view, hover details,
custom range, agent filter, empty period, bad address values, clicking a bar. No console errors.
Not checked: real data (neither sync has run on real keys yet).


## Phase 4: Leads, then Calls and transcripts (DONE, shown on sample data)

Built: `src/lib/leads.ts`, `src/lib/calls.ts`, `src/lib/people.ts`, `src/lib/csv.ts`, `src/lib/recordings.ts`,
`src/lib/clock.ts`, `src/components/data/*`, `src/components/calls/call-player.tsx`, pages `leads`, `calls`,
`calls/[id]`, and routes `api/leads/export`, `api/calls/[id]/audio`, `api/calls/[id]/transcript`.

- Leads: search (name, phone, email, lead ID), filters for status, lead status, payment status, "has an open
  question" and "include removed leads", 50 per page, newest call first. Clicking a row opens a side panel
  (`?lead=ID`) with contact, standing, summary, every call, question answers, follow-up questions and payment links.
  Export sends the whole filtered list as CSV (cells starting with = + - @ get a leading quote so spreadsheets do not run them).
- Calls: filters for dates (India days), outcome, lead status, minimum seconds, agent, who called, completed only,
  and a text search inside transcripts and summaries. A call page shows the recording next to the conversation as a
  chat; clicking a time jumps the recording; the line being spoken is highlighted. Download buttons for both.
- A call is matched to a lead by the lead's `conversation_id`, or by the last ten digits of the phone number
  (`phoneKey` in `src/lib/people.ts`), because the sheet and ElevenLabs may write numbers differently.
- Recordings: fetched with `GET /v1/convai/conversations/{id}/audio` the first time someone plays one, then kept in
  `data/recordings/`. With sample data a silent file of the right length is made instead, and the page says so.
- All of this is read only. The ElevenLabs client still only sends GET requests.

Checked in a browser: every filter, search, paging, CSV download, side panel open and close, unknown lead, transcript
link, text search, time jump (audio moved to 0:22 and played), both downloads, a call with no recording, an unknown
call, phone width, and that the export and audio addresses answer 401 when logged out. No console errors.
Not checked: fetching a real recording from ElevenLabs (no working key in the build workspace).


## Phase 5: Voices, then Agents (DONE on sample data; real publish NOT yet tried)

Owner's decisions:
- Publish goes straight to live (the agent's Main branch, which carries 100% of calls), after a confirm step.
- Editable settings: prompt, first message, voice, language, call timing (longest call, wait before speaking again,
  hang up after silence), voice tuning (speed, stability, similarity), AI model (language model, temperature).

What was found on ElevenLabs (read only): every agent is versioned; an update with no branch id writes a new version
on Main. The live agent has an empty first message (the other person speaks first).

Built:
- `src/lib/agent-fields.ts`: the editable settings and where each sits under `conversation_config`.
- `src/lib/agent-publish.ts`: drafts, publish, restore. Tables `agent_drafts` and `agent_versions` (migration 0001).
- `src/sync/elevenlabs/write.ts`: the ONLY file that writes to ElevenLabs. Two actions:
  `PATCH /v1/convai/agents/{id}` (only the changed fields) and `POST /v1/text-to-speech/{voice_id}` (test line).
- Publish flow: confirm, then read the agent fresh; if any editable setting changed on ElevenLabs since the draft
  began, stop and show the new values; else send the change, store before and after, remove the draft.
- Restore: makes a draft of the earlier values; it goes live only through the same publish step.
- With sample data nothing is sent: publishing changes the local copy only, and voices play a placeholder tone.
- Agents list: calls, pickup rate, HOT rate, average length, credits per call over the last 30 days.
- Voices: grid with search, language filter, favourites (kept in the dashboard only), sample playback, a test line
  (300 characters at most, spoken with the chosen agent's speech model), and "Use this voice" which makes a draft.
- The language model list comes from `GET /v1/convai/llm/list` when connected.

Checked: 8 automated tests for drafts, publish, stop-when-changed-elsewhere, restore and sample mode (`npm test`,
18 in all). In a browser on sample data: edit, save, compare, cancel, publish, restore, discard, favourites, search,
test line, sample, use this voice, unknown agent, phone width. The exact requests were checked against a local
stand-in server (method, address, key header, body, and a 422 error turned into a readable message).

NOT verified, tell the owner:
- No real publish or test line has been sent to ElevenLabs (no working key in the build workspace, and the live agent
  must not be touched in testing). First real try should be on the draft agent that takes no calls.
- The "Talk to this agent" address (`https://elevenlabs.io/app/talk-to?agent_id=...`) could not be confirmed from the
  ElevenLabs docs (their site is not reachable from the build workspace). Check it opens on first use.
- Allowed ranges for speed, stability and similarity are enforced by ElevenLabs; the editor only does basic checks and
  shows ElevenLabs' own message if a value is refused.
- The API key needs write access to Agents (publish) and Text to Speech (test line).

## Phase 6: Settings (DONE on sample data; real sheet write NOT yet tried)

Owner's decision: when a CSV has no lead ID column, continue the numbering after the highest ID in the sheet.

Built:
- Settings page with four sections: Data, Call settings, Lead upload, Connections (with plan price).
- `src/sync/sheet/write.ts` is the only file that writes to Google: one cell at a time for settings
  (`PUT values/{range}?valueInputOption=RAW`) and append for leads (`POST values/{range}:append`, RAW, INSERT_ROWS).
  Write scope `https://www.googleapis.com/auth/spreadsheets`; reads keep the read-only scope.
- Call settings (`src/lib/call-settings.ts`): six settings found by name in the Settings tab. Save flow: review, confirm
  (extra tick box when turning calling on or raising calls at a time), re-read the tab, stop if a value changed since
  the page loaded, write only the changed cells in the sheet's own style (number, text, tick box).
- Lead upload (`src/lib/lead-import.ts`): CSV parse, column matching, phone cleaning to 91 plus ten digits (first digit
  6 to 9), duplicates by last ten digits against the sheet and within the file, summary, confirm. On confirm the Leads
  tab is read again; if the summary differs nothing is added. A backup is saved first. New rows get status HOLD;
  attempts and the other call columns are left empty. IDs continue in the sheet's style (plain numbers or prefix).
- Backups: `data/backups/leads-DATE-TIME-reason.csv` (India time), newest 30 kept, download from the Data section.
- Connections save into `.env` (only the four known names) and `process.env`; keys never go back to the browser.
- With sample data nothing is sent to Google; saves and uploads change the local copy only and say so.

Checked: 13 automated tests (`npm test`, 31 in all). In a browser on sample data: review and confirm, the tick box,
bad hours, upload preview, import, duplicate re-upload, empty file, backup download, connection error messages,
logged-out requests (401), a file-name trick on the backup download (404), phone width. Against a local stand-in for
Google: exact requests for saving cells and appending rows, stop-when-changed, and a 403 turned into "give the service
account the Editor role".

NOT verified, tell the owner:
- No real write to the sheet has been made. The service account must be an Editor of the sheet.
- Whether the attempts column (G) is filled by a per-row formula. Appended rows leave it empty.
- Connection details saved from the page live in the server's `.env`; some hosts replace that file on redeploy.

All six phases are built. Next: the owner chooses a hosting service and does the first real run (README, "Before the
first real use").

## Hosting (Docker files written; NOT yet run on the owner's server)

Owner's answers: a Hostinger VPS that already runs n8n and other apps in Docker; no domain yet; the owner runs the
commands by copy and paste.

- `Dockerfile`, `docker-compose.yml`, `server.sh` (asks for the password on first run, then builds and starts),
  `scripts/docker-start.sh`, guide in `HOSTING.md`. Data and the settings file live in `data/` (`ENV_FILE=/app/data/.env`).
- Served on port 3210 (`DASHBOARD_PORT` changes it), plain http for now.
- Checked in the build workspace: the image builds, `server.sh` creates the settings file, login works, every page
  opens on an empty install, a saved connection survives a restart.
- NOT done: a secure https address. It depends on what gateway (Traefik, Nginx) the server already has. Ask the owner
  for the list of running containers before proposing steps.

## Live install (DONE)

- Installed on the owner's Hostinger VPS through the Hostinger connector, as Docker Manager project `dashboard`, from
  the image built by GitHub Actions, behind the server's existing Traefik with a Let's Encrypt certificate.
  The address is "dashboard." plus the server's host name (not written here).
- Checked from outside: https works, login works, the login cookie is marked secure, every page opens, empty install.
- Data is in the Docker volume `dashboard_dashboard_data`. Update = Docker Manager "update" on the project.
- The team password was generated and given to the owner in chat; it is a project value in Docker Manager.
- Still to do by the owner: enter the ElevenLabs key, sheet and Google service account on the Settings page, then the
  README's "Before the first real use" list. The server has no Hostinger firewall group (all ports open).

## Restyle (DONE, live)

Owner asked for a light, minimal look with a fixed palette. Backup of the earlier look: git tag `backup-before-restyle`
and the image tagged with that commit's full id.

- All colors come from the tokens in `src/app/globals.css` (light is the default, dark is a soft grey). `primary` is the
  charcoal main button; links use the separate `link` color; `hot`, `warm`, `cold`, `success` are new tokens.
- HOT, WARM and COLD are an 8px dot beside normal text (`StatusDot` in `src/components/data/badges.tsx`).
- One filled button per page (Apply, Save as draft, Review changes, Log in); other buttons are plain. Publish and
  "Add leads" use a plain button with a darker border.
- Numbers are grouped into divided cards (Overview key numbers, Queue, earlier versions). No shadows on cards.
- Notices and "changed" pills are neutral; only success and error text is colored.
- No features, links, texts or data were changed. Automated tests, type check, lint and build pass.

## Call sheet redesign (in progress, on branch `call-sheet`, NOT live)

Owner's brief: turn Leads into an Excel-like call sheet for a sales team, then a call panel, then restyle Calls and the
other pages. Overview is locked: compare it with `docs/screenshots/baseline/` after every phase (take the screenshots
with the fixed date range 22 Nov to 20 Dec 2026 on sample data; they must be byte-identical). Publish only in phase 5.
Backup before this work: git tag `backup-before-call-sheet`.

Owner's decision: the team's entries are saved in the dashboard only (table `team_leads`), never in the Google Sheet.
A team rating is kept beside the AI's rating, and a team result does not stop the AI from calling.

Phase 2 (DONE, waiting for the owner's OK): `src/components/leads/call-sheet.tsx`, `src/lib/call-sheet.ts`,
`src/lib/call-sheet-shared.ts`, routes `api/leads/sheet`, `api/leads/team`, `api/leads/next`, migration `0002`.
Grid with row numbers, fixed header and Name column, sorting, 44px or 34px rows, bottom tabs with counts, keyboard
editing, auto-save with a "not saved" bar that keeps what was typed, undo, copy, loading 100 rows at a time while
scrolling. Search, filters and CSV export are kept (the export gained four team columns). "Call next lead" opens the
old read-only lead panel for now; phase 3 replaces it with the call panel.
Still to do: phase 3 call panel, phase 4 Calls and other pages plus phone layout, phase 5 tests and publish.

Phase 3 (DONE, waiting for the owner's OK): `src/components/leads/call-panel.tsx`. "Call next lead" and the phone
button in the Name column open a 352px call panel (full screen on a phone): AI summary, result buttons, call-back
date and time (required for Call back), HOT/WARM/COLD, notes, "Save and open next lead", and a link to the old
read-only details (`?lead=ID&view=details`). Calls are placed on the caller's own phone: "Start call" is a `tel:` link
and there is a copy-number button. The glass bar only times the call; it has "Call ended" and no Mute, because the
dashboard does not carry the call. The owner's ElevenLabs workspace has two lines (Twilio, and an Indian number over a
Vobiz SIP trunk), both assigned to the AI agent only. Call length is not stored.

Phase 4 (DONE, waiting for the owner's OK): Calls table with Time, Person, Called by, Result, Length, Lead (credits
stay on the call's own page; "Called by" is always the AI agent or "They called", because team calls are not
recorded). Loading placeholders with a shimmer per page (`loading.tsx` in leads, calls, agents, voices, settings; the
Overview keeps its own). They only show in the production build, where pages are preloaded. Empty screens use
`EmptyState` (one sentence, one action); page errors use `PageProblem`. Entrances are 180ms and switched off for
reduced motion. On phones (under 640px) each lead is a simple row with a 44px call button and the call panel fills
the screen. Fields on the inner pages use the white background and 10px corners.

Phase 5 tests (DONE; publishing waits for the owner's OK): on a production build, every inner page at 390, 768, 1366
and 1920px in light and dark had no page errors and no sideways scrolling; all text is at least 4.5 to 1 (two findings
fixed); login, wrong password, log out, sync button, filters, CSV export, editing, undo, saving after reload, keyboard
use of the toolbar, grid and call panel all pass; a brand-new empty database shows the right empty screens. Overview
is byte-identical to the baseline in light and dark. To publish: merge `call-sheet` into `main`, wait for the image
build, then "update" the `dashboard` project. The start script runs migration `0002` by itself.

Call sheet redesign: PUBLISHED (all five phases). Checked on the live address, read-only: login, every page loads,
the Leads call sheet and the new Calls table are shown, the database upgrade ran by itself, Overview layout unchanged.
The owner has since entered an ElevenLabs key and a sheet ID on the live site; real calls now sync. The Google service
account is still not set up, so Leads is empty on the live site and the call sheet has not been used on real leads.
To go back: in the `dashboard` project's values set IMAGE to the image tagged with the full commit id of
`backup-before-call-sheet`, then redeploy. The extra `team_leads` table does not disturb the older version.

## Sheet connection through an Apps Script web app (built on branch `sheet-bridge`, NOT live)

The owner's Google policy blocks service account keys, so the sheet is reached through a new standalone Apps Script
(`apps-script/Code.gs`, guide in `apps-script/SETUP.md`). The owner's existing calling script must never be touched.
- Dashboard side: `src/sync/sheet/apps-script.ts` (POST with the secret in the body, follows the redirect, reads retried
  three times, writes sent once). `fetchSheet` and `fetchTabAsShown` use it whenever `APPS_SCRIPT_URL` and
  `APPS_SCRIPT_SECRET` are set. Settings > Connections has "Apps Script link" and "Secret" in place of the sheet ID and
  service account fields (the service account code path still exists but has no screen).
- The script is read-only unless Script Properties `ALLOW_SETTINGS_WRITE` / `ALLOW_LEAD_WRITE` are `yes`. Owner's rule:
  keep both off until they approve. The dashboard shows "read-only for now" on call settings and lead upload.
- From the Settings tab only the six call settings are sent (owner's addition), so "other settings" is empty.
- "Not interested" (owner chose option 2): `/leads/not-interested` lists people the team marked Not interested whom
  the sheet does not show as DNC, with lead ID, name, phone, a count and a CSV export. The dashboard writes nothing.
- Tests: `tests/apps-script.test.ts` runs the real script in a stand-in (`tests/helpers/fake-apps-script.ts`).
- NOT verified: the real Google web app (redirect, "Anyone" access, time limits) and the owner's real sheet.

Sheet connection: PUBLISHED (the dashboard side). The live Connections page shows "Apps Script link" and "Secret";
the saved ElevenLabs key was kept. The owner has not created the Apps Script yet (setup is being done step by step).
Git tags do not reach GitHub from the build workspace (the push says "up-to-date" but no tag arrives). Backups are
therefore kept as branches: `backup/before-restyle`, `backup/before-call-sheet`, `backup/before-sheet-bridge`. Each has
a ready-made image tagged with its full commit id.
