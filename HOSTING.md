# Putting the dashboard on your own server (Docker)

This guide is for a rented Linux server (a VPS) that already has Docker, for
example one that runs n8n. The dashboard is added as one more Docker app. It
does not change or restart your other apps.

Every grey box is one command. Copy it, paste it into the server's terminal,
and press Enter.

## 1. Open the server's terminal

In your hosting account, open the VPS and press the button for its terminal
(on Hostinger it is called "Browser terminal" or "Terminal"). You should see a
line ending in `#` or `$` that waits for typing.

## 2. Download the dashboard

Replace `REPOSITORY-ADDRESS` with the address of this repository on GitHub,
ending in `.git`.

```bash
cd ~ && git clone REPOSITORY-ADDRESS calling-agent-dashboard
```

You should see "Cloning into 'calling-agent-dashboard'..." and no error.

## 3. Set it up and start it

```bash
cd ~/calling-agent-dashboard && ./server.sh
```

- It asks you to choose the team password (at least 12 characters). Nothing
  shows while you type. That is normal.
- Then it builds and starts the dashboard. The first time takes a few minutes.
- At the end you should see: "The dashboard is running on port 3210."

## 4. Open it

In your browser go to `http://YOUR-SERVER-IP:3210`, using the IP address shown
in your hosting account, and log in with the password you chose.

If the page does not open, the server's firewall is probably blocking the
port. In your hosting account's firewall settings, add a rule that accepts
TCP port 3210. If the server uses the `ufw` firewall, this opens it:

```bash
ufw allow 3210/tcp
```

## Important: this address is not encrypted

An address that starts with `http://` and a number sends the password and the
data without encryption. Use it for a first look. Before relying on it, give
the dashboard a secure `https://` address through the same web gateway your
other apps use (for example Traefik or Nginx). How to do that depends on what
is already on the server.

## 5. Connect your accounts

Open **Settings** in the dashboard, enter the ElevenLabs key, the sheet and the
Google service account under **Connections**, and press each **Test** button.
Then follow "Before the first real use" in the README.

## Later

Update to the newest version (keeps all data and the password):

```bash
cd ~/calling-agent-dashboard && git pull && ./server.sh
```

See what the dashboard has been doing (last 40 lines of its log):

```bash
cd ~/calling-agent-dashboard && docker compose logs --tail 40
```

Stop it, and start it again:

```bash
cd ~/calling-agent-dashboard && docker compose stop
```

```bash
cd ~/calling-agent-dashboard && docker compose start
```

Use another port, for example 8080, if 3210 is taken:

```bash
cd ~/calling-agent-dashboard && DASHBOARD_PORT=8080 ./server.sh
```

## Where your data is

Everything the dashboard stores is in the `data` folder inside
`calling-agent-dashboard`: the database, cached recordings, lead backups and
the settings file `data/.env` (password and keys). Updating never touches it.
Copy this folder somewhere safe from time to time. To change the password,
edit `data/.env` and run `./server.sh` again.

## Another way: a server panel with Docker Manager and Traefik

If your hosting panel can add Docker apps from a compose file and the server
already runs the Traefik web gateway (Hostinger's Docker Manager does both),
no terminal is needed and the dashboard gets a secure `https` address:

1. Every change to the `main` branch builds a ready-made image
   (`.github/workflows/docker-image.yml`). Its address is
   `ghcr.io/YOUR-GITHUB-NAME/calling-agent-dashboard:latest`, in lower case.
2. In the panel, add a project named `dashboard` with the contents of
   `deploy/docker-manager-compose.yml` and these three values:
   `IMAGE`, `TRAEFIK_HOST` (the server's own host name) and
   `DASHBOARD_PASSWORD`.
3. Open `https://dashboard.` followed by the server's host name.

To update, use the panel's "update" action on the project: it downloads the
newest image and keeps the data. To change the password, edit
`DASHBOARD_PASSWORD` in the project's values and redeploy.
