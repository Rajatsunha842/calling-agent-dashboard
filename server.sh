#!/usr/bin/env bash
# Sets up or updates the dashboard on a server that has Docker.
# Run it from inside the project folder:   ./server.sh
# It is safe to run again: it never deletes data and keeps your password.
set -euo pipefail
cd "$(dirname "$0")"

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker with 'docker compose' was not found on this server. Stop here and ask for help."
  exit 1
fi

mkdir -p data
SETTINGS=data/.env

if [ ! -f "$SETTINGS" ]; then
  echo "First-time setup."
  echo "Choose the password your team will type to open the dashboard."
  echo "Use at least 12 characters. Do not use the ' character. Nothing shows while you type."
  while true; do
    read -r -s -p "Password: " PASS; echo
    read -r -s -p "Type it again: " PASS2; echo
    if [ "$PASS" != "$PASS2" ]; then echo "The two did not match. Try again."; continue; fi
    if [ "${#PASS}" -lt 12 ]; then echo "Too short. Use at least 12 characters."; continue; fi
    case "$PASS" in *"'"*) echo "Please avoid the ' character."; continue ;; esac
    break
  done
  SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  umask 077
  {
    echo "# Settings for the dashboard. Keep this file private."
    echo "DASHBOARD_PASSWORD='$PASS'"
    echo "SESSION_SECRET=$SECRET"
    echo "SYNC_INTERVAL_MINUTES=5"
  } > "$SETTINGS"
  echo "Saved. The ElevenLabs key and the Google Sheet are entered later, on the dashboard's Settings page."
fi

# The app inside the container runs as user 1000 and must be able to write here.
chown -R 1000:1000 data 2>/dev/null || sudo chown -R 1000:1000 data

echo "Building and starting the dashboard. The first time takes a few minutes."
docker compose up -d --build

PORT="${DASHBOARD_PORT:-3210}"
echo "Waiting for it to answer..."
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/login" 2>/dev/null; then
    echo
    echo "The dashboard is running on port ${PORT}."
    echo "Open it in a browser at:  http://YOUR-SERVER-IP:${PORT}"
    exit 0
  fi
  sleep 2
done
echo "It did not answer yet. Show the last lines of its log with:  docker compose logs --tail 40"
exit 1
