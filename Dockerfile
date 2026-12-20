# Runs the dashboard as one self-contained app. Its data (the database,
# recordings, backups and the settings file) lives in /app/data, which the
# server keeps in the "data" folder next to docker-compose.yml.
FROM node:22-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
# Install scripts are skipped: the database package ships ready-made files, so nothing needs compiling.
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build && mkdir -p /app/data && chown -R node:node /app/data /app/.next

ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/app/data/dashboard.db \
    ENV_FILE=/app/data/.env

USER node
EXPOSE 3000
CMD ["sh", "scripts/docker-start.sh"]
