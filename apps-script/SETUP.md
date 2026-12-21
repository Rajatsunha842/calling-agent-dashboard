# Connecting the Google Sheet with an Apps Script web app

Use this when your Google account is not allowed to create service account
keys. It is a new, separate Apps Script project. It is not your calling
script, and it never touches that script or its triggers.

## What it can do

- **Read** six tabs: Leads, Call Answers, Follow-ups, Settings, Calls, Payments.
  From Settings it sends only the six call settings; keys, tokens, IDs and
  message templates never leave the sheet.
- **Write nothing** until you switch writing on. Even then it can only change
  the value of one of the six call settings, and add new lead rows at the end
  with status HOLD. It has no code to delete, sort, clear or overwrite leads.

## Setup

1. Go to script.google.com with the Google account that can open the sheet.
   Press **New project**. Name it "Calling Dashboard sheet bridge".
2. Delete everything in the editor and paste the whole of `Code.gs`. Save.
3. Open **Project Settings** (the gear), scroll to **Script Properties**, and add:
   - `SHEET_ID`: the long ID in the sheet's address, between `/d/` and `/edit`.
   - `DASHBOARD_SECRET`: a long random text of at least 32 characters, with no
     spaces. A password manager's generator is a good way to make one.
4. Press **Deploy**, **New deployment**, type **Web app**. Set **Execute as**
   to **Me** and **Who has access** to **Anyone**. Press Deploy and allow the
   access Google asks for. Copy the **Web app** link, which ends in `/exec`.
5. In the dashboard open **Settings**, **Connections**. Paste the link, press
   Save. Paste the secret, press Save. Press **Test**.

"Anyone" is needed because the dashboard's server cannot sign in to Google.
The secret is what protects the link: without it the script answers nothing.

## Switching writing on, later

In Script Properties add `ALLOW_SETTINGS_WRITE` with the value `yes` to let
the dashboard change call settings, and `ALLOW_LEAD_WRITE` with the value
`yes` to let it add leads. Remove a property to switch that off again. No new
deployment is needed.

## Changing the secret

Change `DASHBOARD_SECRET` in Script Properties, then save the new secret on
the dashboard's Settings page. Until both match, the dashboard cannot read
the sheet.

## After changing the code

Press **Deploy**, **Manage deployments**, the pencil, choose **New version**,
and Deploy. The link stays the same.
