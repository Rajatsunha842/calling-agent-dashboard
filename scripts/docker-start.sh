#!/bin/sh
# Start-up inside the Docker container: load the settings file, bring the
# database up to date, then start the dashboard.
set -e
if [ ! -f "$ENV_FILE" ]; then
  echo "No settings file found at $ENV_FILE. Run ./server.sh on the server to create it."
  exit 1
fi
node --env-file="$ENV_FILE" --import tsx scripts/migrate.ts
exec node --env-file="$ENV_FILE" node_modules/next/dist/bin/next start
