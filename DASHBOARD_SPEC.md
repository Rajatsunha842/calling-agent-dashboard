# Calling Agent Dashboard: Project Spec

This file is the full brief for the project. Claude Code: read all of it before doing anything.

## 1. Prompt (instructions for Claude Code)

You are building a web dashboard for an AI calling agent. The agent is an ElevenLabs Conversational AI agent that phones the leads listed in a Google Sheet and marks each one HOT, WARM or COLD. Today the owner has to open the sheet and the ElevenLabs site to see what happened. The dashboard replaces that.

How to work:

1. Read this whole file first.
2. Ask the owner any questions you need answered. Keep them few and in plain language, because the owner is not a developer.
3. Show a short plan and the page layout, and wait for an OK.
4. Build in the phases listed in section 6. Show each phase running before you start the next one.
5. Phases 1 to 4 are strictly read only. Do not place calls, change any agent, or write to the sheet while building or testing. Use the sample data or read-only requests for tests.
6. Never put real keys, phone numbers, names or other personal data into the code, the README, sample data or commit messages. Keys live only in `.env`. Sample data must be invented.
7. Check the current ElevenLabs and Google Sheets API docs for exact endpoints and fields. Do not guess them from memory.
8. If you have any doubt at any point, stop and ask the owner before proceeding further. This covers anything unclear or missing in this file, a choice between two reasonable options, and anything that does not match what you find in the sheet or the API. Do not assume and do not guess.

## 2. How it works today (the data to read)

**Google Sheet.** The owner will supply the spreadsheet ID and a service account. An Apps Script in the sheet does the dialing. Tabs:

- `Leads`: header is on row 3. Columns: `lead_id, name, phone, webinar_minutes, consent, status, attempts, next_call_time, lead_status, last_call, conversation_id, summary, link_sent, payment_status, callback_time, email`.
  - `status` is the dialing state: NEW, CALLING, NO_ANSWER, RETRY, CALLBACK, HOLD, DONE, DNC.
  - `lead_status` is the outcome: HOT, WARM, COLD.
  - `conversation_id` links the row to the ElevenLabs call.
- `Call Answers`: one row per answered call. Columns: serial number, date, name, email, a blank column, phone, status, five qualifying-question answers (Q1 to Q5), a call back / note column, and a recording link.
- `Follow-ups`: questions the agent could not answer. Header is on row 3: `date, lead_id, phone, question, type, status, answered_by, answer`.
- `Settings`: key in column A, value in column B. Includes `calling_enabled`, `only_allowed_numbers`, `calls_per_run`, `max_attempts`, `retry_after_minutes`. Calls only run 9 AM to 9 PM India time.

Read the real header rows at startup and map columns by name, not by position, because columns change sometimes. Show question columns using whatever header text the sheet has.

**ElevenLabs API.** The owner will supply an API key. Use it for: the list of calls and each call's details (transcript, duration, status, credits charged, data collection results such as `lead_status`), call audio, the agents and their settings, the voices, and subscription credit usage.

## 3. Pages

### 3.1 Overview (home page)
The whole operation at a glance, with a date range picker (Today, 7 days, 30 days, custom) and an agent filter.

- Top row of number tiles: calls placed, calls answered (and pickup rate), calls completed, HOT leads, WARM leads, COLD leads, credits spent, credits left this billing period.
- Spend section: credits used per day, average credits per call and per answered call, cost per HOT lead, and a breakdown of where credits go (voice calling versus the language model, if the API gives that split; otherwise by agent and by day). Let the owner enter the plan price so credits also show in rupees.
- Calling section: calls per day split by outcome (answered, no answer, failed), a funnel from Leads to Dialed to Answered to WARM to HOT to Paid, and pickup rate by hour of day to show the best time to call.
- Queue section: how many leads are NEW, in RETRY, CALLBACK, HOLD, DNC and DONE.
- Action lists: callbacks due today and overdue, newest HOT leads, open Follow-up questions.
- Clicking any tile or chart segment opens the matching filtered list.

### 3.2 Leads
A searchable, filterable table of all leads (status, lead_status, attempts, last call date, payment status). Clicking a lead opens its detail panel: contact info, every call to that lead, the question answers, the summary, callback time, and a link to the transcript. Export the filtered list to CSV.

### 3.3 Calls and transcripts
A list of all calls with date, lead name, duration, outcome, lead_status and credits. Filters for date, outcome, lead_status, minimum duration and agent, plus text search inside transcripts. Opening a call shows an audio player for the recording next to the transcript as a chat (agent on one side, prospect on the other), with timestamps that jump the audio when clicked, plus the summary and collected answers. Add download buttons for the recording and the transcript.

### 3.4 Agents
List the ElevenLabs agents with each one's numbers (calls, pickup rate, HOT rate, average duration, credits per call). Opening an agent shows an editor for its prompt, first message, voice, language and the main call settings, and a "talk to this agent" test link.
Safety rule: never write changes straight to the live agent. Save edits as a draft, show a before and after comparison, and publish only when the owner presses a Publish button and confirms. Keep a copy of the previous version for rollback.

### 3.5 Voices
A grid of all voices in the ElevenLabs account with name, language, accent and labels, a play button for the sample, a box to type a test line (Hindi or English) and hear it, a favourites mark, and a "use this voice for agent X" action that follows the same draft and confirm rule.

### 3.6 Settings
- Call settings: view and edit the values in the sheet's `Settings` tab (calling on or off, calls at a time, max attempts, retry gap, calling hours). Turning calling ON or raising calls at a time must ask for confirmation, because it starts real phone calls that cost money.
- Lead upload: drag in a CSV, preview it, map its columns to the Leads columns, clean phone numbers to the Indian format (91 followed by 10 digits), flag duplicates against existing leads by phone, flag invalid numbers, then show a summary (new, duplicate, invalid) before confirming. New rows are appended to the `Leads` tab with status HOLD by default, so nothing gets dialed until released. Never overwrite or delete existing rows.
- Data: a "sync now" button, last sync time, and a backup button that downloads the Leads tab as a file. Take a backup automatically before any import.
- Connections: where the ElevenLabs key, the sheet ID and the plan price are entered, with a "test connection" button for each.

## 4. Technical requirements

- Next.js (App Router) with TypeScript, Tailwind and shadcn/ui, and Recharts for charts. Clean, modern look with a left sidebar, light and dark mode, and it must work on a phone.
- Keep a local database (SQLite through Prisma or Drizzle) as the dashboard's store. A sync job pulls calls from ElevenLabs and rows from the sheet every few minutes and on demand, so pages load fast and history is kept even if the sheet changes. Store transcripts in the database. Fetch audio on demand through the server and cache it.
- The Google Sheet stays the source of truth for dialing. The dashboard only writes to it in two places: the Settings tab and appending uploaded leads.
- All keys stay on the server in `.env`. Nothing secret goes to the browser. Provide a `.env.example`.
- Protect the dashboard with a simple password login, because it holds phone numbers and call recordings.
- Show all times in India time (Asia/Kolkata).
- Every page needs loading, empty and error states. If ElevenLabs or Google is unreachable, show the last synced data with a clear notice.
- Include a seed script with invented sample data so the dashboard can be seen before the real keys are connected.

## 5. Deliverables

- The working app, runnable with one command.
- A README with setup steps a non-developer can follow, including how to create the Google service account and share the sheet with it.
- `.env.example` listing every setting needed.
- A `PROGRESS.md` file that you update at the end of every phase: what is done, what is next, and any open questions. This lets a new session pick up where the last one stopped.

## 6. Build order

1. Project setup, login, sidebar layout, database, and the sample data.
2. Sync from the Google Sheet and ElevenLabs (read only).
3. Overview page.
4. Leads page, then Calls and transcripts page.
5. Voices page, then Agents page (read only first, then draft and publish).
6. Settings: connections, call settings, CSV upload, backups.

---

## Copy-paste prompts

**To start** (put this file in an empty project folder, open Claude Code there, and paste):

```
Read DASHBOARD_SPEC.md in this folder completely. It is the full brief for this project. Follow the instructions in section 1: ask me your questions, show me the plan and page layout, and wait for my OK before building phase 1. If you have any doubt at any point, ask me before proceeding further.
```

**To continue** (paste after each phase, or at the start of a new session):

```
Read DASHBOARD_SPEC.md and PROGRESS.md. Continue with the next unfinished phase. Show it to me running when it is done, update PROGRESS.md, then stop and wait for my OK. If you have any doubt, ask me before proceeding further.
```
