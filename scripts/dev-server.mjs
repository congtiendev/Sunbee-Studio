// Runs the API server under `tsx watch` with stdin detached.
//
// `tsx watch` never starts the server when its stdin is an open pipe — which is exactly
// what `concurrently` hands its children — so `npm run dev` / `npm run dev:electron`
// would hang silently with nothing listening on SUNBEE_PORT. Detaching stdin avoids
// that; the only thing lost is tsx's "press Enter to restart" shortcut.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const tsxPkgPath = require.resolve("tsx/package.json");
const tsxCli = path.join(path.dirname(tsxPkgPath), require(tsxPkgPath).bin);

// While `npm run prod` runs on the same data/, it does the background jobs (CapCut export copy, Threads refresh,
// voice engine warm-up); two servers doing them would copy the same files twice and keep two voice engines in RAM.
const env = { ...process.env };
try {
  const prod = JSON.parse(readFileSync(path.join("data", "prod", "running.json"), "utf8"));
  process.kill(prod.pid, 0);
  env.SUNBEE_BACKGROUND_JOBS = "0";
  console.log(`[dev] prod is running on :${prod.port} — background jobs left to it`);
} catch {
  // no prod running
}

const child = spawn(process.execPath, [tsxCli, "watch", "server/index.ts"], {
  env,
  stdio: ["ignore", "inherit", "inherit"],
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
