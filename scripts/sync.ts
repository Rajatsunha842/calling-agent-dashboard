import "./env";
import { openDatabase } from "../src/db/client";
import { runSync } from "../src/sync/run";

// Runs one sync from the terminal: npm run sync
runSync(openDatabase()).then((result) => {
  if (result.status === "not_connected") {
    console.log("Nothing is connected yet. Fill in the Google Sheet and ElevenLabs settings in .env first.");
  } else if (result.status === "done") {
    for (const r of result.results) console.log(`${r.ok ? "OK  " : "FAIL"} ${r.source}: ${r.message}`);
    if (!result.ok) process.exitCode = 1;
  }
});
