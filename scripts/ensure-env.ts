/**
 * Makes sure a usable .env file exists before the dashboard starts.
 * It creates one from .env.example on the first run and fills in the random
 * login secret. The password is always chosen by the owner.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";

const FILE = ".env";

function read(key: string, text: string) {
  return text.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]?.trim() ?? "";
}

let text: string;
let created = false;
if (fs.existsSync(FILE)) {
  text = fs.readFileSync(FILE, "utf8");
} else {
  text = fs.readFileSync(".env.example", "utf8");
  created = true;
}

if (read("SESSION_SECRET", text).length < 32) {
  const secret = randomBytes(32).toString("hex");
  text = /^SESSION_SECRET=.*$/m.test(text)
    ? text.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`)
    : `${text.trimEnd()}\nSESSION_SECRET=${secret}\n`;
  fs.writeFileSync(FILE, text, { mode: 0o600 });
} else if (created) {
  fs.writeFileSync(FILE, text, { mode: 0o600 });
}

if (!read("DASHBOARD_PASSWORD", text)) {
  console.error(
    [
      "",
      created ? "A new .env file was created for you." : "The .env file has no password yet.",
      "One step is left before the dashboard can start:",
      "",
      "  1. Open the file named .env in this folder.",
      "  2. Type a password after DASHBOARD_PASSWORD=  (for example DASHBOARD_PASSWORD=choose-something-long)",
      "  3. Save the file and run the same command again.",
      "",
    ].join("\n"),
  );
  process.exit(1);
}
