# Calling Agent Dashboard

A private web dashboard for an AI calling agent. It shows what the agent did
(calls, leads, spend) in one place, so you do not have to open the Google Sheet
and the ElevenLabs site.

**Status:** all 6 phases are built: login, layout, database, the sync from the
Google Sheet and ElevenLabs, and the Overview, Leads, Calls, Voices, Agents and
Settings pages. Everything has been tested on sample data. The first run with
your real keys happens on your own server (see "Before the first real use").

## What you need

- A computer or server with [Node.js](https://nodejs.org) version 22 or newer.
- This project folder.

## Start it (sample data)

1. Open a terminal in this folder.
2. Install the parts the dashboard needs. This is only needed once.

   ```bash
   npm install
   ```

3. Start the dashboard.

   ```bash
   npm run demo
   ```

4. The first time, it stops and asks you to choose a password:
   - Open the file named `.env` in this folder (it was just created).
   - Type your password after `DASHBOARD_PASSWORD=` and save the file.
   - Run `npm run demo` again.
5. Open <http://localhost:3000> in your browser and log in with that password.

`npm run demo` refills the database with invented sample data every time it
starts. It refuses to do that once real data has been synced.

## Start it (real use)

```bash
npm run live
```

This prepares the database, builds the dashboard and starts it on port 3000
without touching the data. It shows whatever the last sync stored in the
database.

## Settings (`.env`)

All keys and passwords live only in the `.env` file on the server. They are
never sent to the browser and the file is never saved to GitHub.
`.env.example` lists every setting with an explanation.

| Setting | What it is |
|---|---|
| `DASHBOARD_PASSWORD` | The one password your team shares to log in. |
| `SESSION_SECRET` | Random text that signs logins. Created for you. Changing it logs everyone out. |
| `DATABASE_PATH` | Where the dashboard keeps its own copy of the data. |
| `ELEVENLABS_API_KEY` | Your ElevenLabs API key. |
| `ELEVENLABS_API_BASE` | Leave empty unless ElevenLabs gave you a regional address. |
| `GOOGLE_SHEET_ID` | The ID of your leads sheet. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | The Google robot account that reads the sheet. |
| `SYNC_INTERVAL_MINUTES` | How often fresh data is pulled. 5 if left empty. |

To change the password, edit `DASHBOARD_PASSWORD` in `.env` and restart.

## Connecting Google Sheets

The dashboard reads your sheet through a "service account": a robot Google
account that only sees the sheets you share with it.

1. Go to <https://console.cloud.google.com> and sign in.
2. Create a project (top bar, project menu, **New project**). Any name works.
3. Open **APIs & Services → Library**, search for **Google Sheets API** and press **Enable**.
4. Open **APIs & Services → Credentials**, press **Create credentials → Service account**, give it a name and press **Done**.
5. Click the new service account, open the **Keys** tab, press **Add key → Create new key → JSON**. A file downloads. Keep it private.
6. Open that file in a text editor. Copy `client_email` into `GOOGLE_SERVICE_ACCOUNT_EMAIL` in `.env`. Copy `private_key` into `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`: keep it on one line, inside double quotes, with the `\n` marks exactly as they are.
7. Open your Google Sheet, press **Share**, and paste the `client_email` address. Choose **Editor** if you want to change call settings or upload leads from the dashboard. **Viewer** is enough if you only want to look.
8. Copy the sheet ID from the sheet's web address (the long text between `/d/` and `/edit`) into `GOOGLE_SHEET_ID`.

9. Restart the dashboard and press the sync button (the round arrows at the top right). The "Sample data" badge is replaced by "Last synced just now".

Google changes the wording of these screens from time to time.

### How syncing works

- The dashboard pulls a fresh copy every few minutes and whenever you press the sync button. `npm run sync` does the same from a terminal.
- It only reads. Sheet tabs read: Leads, Call Answers, Follow-ups, Settings, Calls and Payments. From ElevenLabs: calls with transcripts, agents, voices and credit usage.
- Columns are found by their header text, so you can move or add columns. Do not rename the headers the dashboard relies on, such as `lead_id` and `phone`.
- Dates in the sheet are stored in the spreadsheet's own time zone (File → Settings). The dashboard converts them to India time. Do not change that time zone setting without checking the dashboard afterwards.
- The first real sync removes the sample data.
- If Google or ElevenLabs cannot be reached, the dashboard keeps showing the last copy and the header says "Could not sync".

## Connecting ElevenLabs

1. In ElevenLabs, open **Developers → API keys** and create a key.
2. If you restrict the key, give it **read** access to ElevenLabs Agents (conversations and agents), Voices and User. That covers everything except two actions: **publishing agent edits** needs write access to ElevenLabs Agents, and the **voice test line** needs access to Text to Speech. Without them the dashboard still works, and those two buttons show a clear message.
3. Paste it into `ELEVENLABS_API_KEY` in `.env` and restart the dashboard.

The first sync reads your whole call history and can take a few minutes.
Transcripts for older calls are fetched 400 at a time, so a long history fills in
over the next few syncs.

A call nobody picked up is shown as **not answered**. ElevenLabs keeps such calls
as "initiated" for good, so the dashboard counts a call as not answered once it
has been ringing for 15 minutes.

## Putting it online

The dashboard keeps its data in a file, so it needs a server that stays on and
has a permanent disk. For a server that has Docker (for example a VPS that
already runs n8n), follow [HOSTING.md](HOSTING.md): two commands set it up.

## Safety rules the dashboard follows

- Phases 1 to 4 only read. They never place calls, change an agent or write to the sheet.
- The Google Sheet stays in charge of dialing. The dashboard will only ever write to the Settings tab and add uploaded leads, each after a confirmation.
- Agent changes are saved as drafts and published only when you press Publish and confirm.
- All times are shown in India time.

## For developers

- Next.js (App Router), TypeScript, Tailwind, shadcn/ui components, Recharts.
- SQLite through Drizzle. Schema: `src/db/schema.ts`. Migrations: `drizzle/`.
- Login: `src/proxy.ts` and `src/lib/auth.ts` (signed httpOnly cookie).
- Sync code: `src/sync/`. Tests: `npm test`.
- Scripts: `npm run db:generate`, `db:migrate`, `db:seed`, `sync`, `lint`, `typecheck`, `test`.
- The shadcn/ui components in `src/components/ui` were written by hand in the standard shadcn layout, so more can be added with the shadcn CLI.

## Editing an agent safely

- Typing in the editor and pressing **Save as draft** changes nothing on ElevenLabs. The draft lives only in the dashboard.
- The draft box shows **Live now** next to **Draft** for every changed setting, and the prompt line by line.
- **Publish…** asks you to confirm. Only then is the change sent, and the very next call uses it.
- Just before sending, the dashboard looks at the agent again. If someone changed it on the ElevenLabs site meanwhile, it stops and shows you the newest values first.
- Every publish keeps a copy under **Earlier versions**. **Restore this version** prepares a draft with the old values, which you publish the same way.
- On the Voices page, **Use this voice…** only prepares such a draft. **Speak my line** uses ElevenLabs credits each time.

## The Settings page

- **Data:** a "Sync now" button, the last sync time, and backups. A backup is a CSV file of the whole Leads tab. One is saved automatically before every lead upload, and the newest 30 are kept in `data/backups` on the server.
- **Call settings:** calling on or off, calls at a time, maximum attempts, retry gap and calling hours. These are written to the `Settings` tab of the sheet, and only after you review the change and confirm it. Turning calling **on** or **raising** calls at a time needs an extra tick box, because it starts real phone calls that cost money. If someone changed the same setting in the sheet since you opened the page, nothing is saved and the page shows the newer value.
- **Lead upload:** choose a CSV file, match its columns, and check the summary (new, duplicate, invalid). Phone numbers are cleaned to 91 followed by 10 digits. Duplicates (by phone) and invalid numbers are skipped. New leads are added to the end of the `Leads` tab with status `HOLD`, so nothing is dialed until you change the status in the sheet. Existing rows are never changed or removed. If the file has no lead ID column, numbering continues after the highest ID in the sheet.
- **Connections:** the ElevenLabs key, the sheet (paste its address) and the Google service account (paste the JSON key file), each with a test button, plus the plan price. These are saved into `.env` on the server and are never shown again in the browser. If your hosting service manages settings itself, enter them there instead, because a redeploy may replace the `.env` file.

The dashboard writes to the sheet in these two places only (the six call settings and added lead rows). All other settings in the sheet are shown for reading only.

## Before the first real use

Nothing below could be tried while building, because the build workspace had no working keys and was not allowed to touch the real sheet or agent.

1. Enter the keys on the Settings page and press each **Test** button.
2. Press **Sync now** and check that the Leads and Calls pages match what you know.
3. Change one harmless call setting (for example the retry gap), then look at the sheet to see it arrived.
4. Upload a CSV with one or two test leads. Check the new rows in the sheet, especially that the `attempts` column behaves like the rows above, then delete them in the sheet if you do not want them.
5. Try the first agent publish on an agent that takes no calls.
