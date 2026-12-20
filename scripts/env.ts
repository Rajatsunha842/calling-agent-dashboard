import fs from "node:fs";

// Scripts run outside Next.js, so they load the .env file themselves.
if (fs.existsSync(".env")) process.loadEnvFile(".env");
