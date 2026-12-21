import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Saves connection details into the server's .env file and makes them
 * active straight away. Values never travel back to the browser.
 */
// ENV_FILE is set when the dashboard runs in Docker, where the settings file sits in the data folder.
const envPath = () => path.resolve(/* turbopackIgnore: true */ process.env.ENV_FILE?.trim() || path.join(process.cwd(), ".env"));
const ALLOWED = new Set(["ELEVENLABS_API_KEY", "GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "APPS_SCRIPT_URL", "APPS_SCRIPT_SECRET"]);

export function saveEnvValues(updates: Record<string, string>) {
  for (const key of Object.keys(updates)) if (!ALLOWED.has(key)) throw new Error(`${key} cannot be changed from the dashboard.`);
  const file = envPath();
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  } catch {
    // No .env yet: it is created below.
  }
  for (const [key, value] of Object.entries(updates)) {
    // One line per value. Line breaks (in the Google key) are kept as \n markers.
    const line = `${key}="${value.replace(/\r?\n/g, "\\n").replace(/"/g, "")}"`;
    const at = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (at >= 0) lines[at] = line;
    else lines.push(line);
  }
  try {
    fs.writeFileSync(`${file}.part`, lines.join("\n").replace(/\n*$/, "\n"), { mode: 0o600 });
    fs.renameSync(`${file}.part`, file);
  } catch {
    throw new Error("The .env file on the server could not be written. If your hosting service manages settings itself, enter this value in its settings page instead.");
  }
  for (const [key, value] of Object.entries(updates)) process.env[key] = value;
}
