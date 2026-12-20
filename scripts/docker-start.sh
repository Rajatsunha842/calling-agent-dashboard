#!/bin/sh
# Start-up inside the Docker container: make sure the settings file exists,
# bring the database up to date, then start the dashboard.
# The password comes from the settings file (written by ./server.sh) or from
# the DASHBOARD_PASSWORD value given to the container. A value given to the
# container wins over the file.
set -e
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  {
    echo "# Settings for the dashboard. Keep this file private."
    echo "SESSION_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  } > "$ENV_FILE"
fi
if [ -z "$DASHBOARD_PASSWORD" ] && ! grep -q '^DASHBOARD_PASSWORD=.' "$ENV_FILE"; then
  echo "No password is set. Give the container a DASHBOARD_PASSWORD value, or run ./server.sh on the server."
  exit 1
fi
node --env-file="$ENV_FILE" --import tsx scripts/migrate.ts
exec node --env-file="$ENV_FILE" node_modules/next/dist/bin/next start
