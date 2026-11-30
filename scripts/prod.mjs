// A frozen copy of Sunbee to use (in the browser or the desktop window) while the code keeps changing.
//
//   npm run prod:deploy   copies the current code (server/, shared/, .claude/skills) and a fresh build of the
//                         frontend into data/prod/releases/<time>, after a type check, and makes it the current one.
//   npm run prod          runs the current release on http://localhost:4400 (SUNBEE_PROD_PORT overrides). When a
//                         deploy makes another release current, it switches to it as soon as the server is idle (no
//                         request open, no background run — a build is never cut off); the desktop window reloads.
//   npm run prod:app      builds the Windows desktop app (release/win) that opens this project's prod — it starts
//                         `npm run prod` itself when it isn't running, and stops it on quit if it started it.
//
// Dev (`npm run dev`, 5173 → 4317) and prod share data/ (one database, one set of files). Prod has no file watcher:
// editing the code never touches it. While prod runs, the dev server leaves the background jobs (copying CapCut
// exports, the Threads refresh, the voice engine warm-up) to prod — see data/prod/running.json and server/index.ts.
// node_modules is shared with the checkout (a junction), so `npm install` reaches prod at its next start.
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unwatchFile,
  watchFile,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "data");
const PROD = path.join(DATA, "prod");
const RELEASES = path.join(PROD, "releases");
const CURRENT = path.join(PROD, "current.txt");
const RUNNING = path.join(PROD, "running.json");
const PORT = process.env.SUNBEE_PROD_PORT || "4400";
const KEEP_RELEASES = 3;

/** What the server reads from the checkout at run time (the rest of it is bundled into dist by Vite). */
const COPY = ["server", "shared", ".claude/skills", "package.json", "tsconfig.json", "tsconfig.server.json"];
const SKIP = new Set(["__pycache__", "node_modules", ".pytest_cache"]);

function binOf(pkg, bin) {
  const pkgPath = require.resolve(`${pkg}/package.json`);
  const meta = require(pkgPath);
  const rel = typeof meta.bin === "string" ? meta.bin : meta.bin[bin ?? pkg];
  return path.join(path.dirname(pkgPath), rel);
}

function run(label, args, failure = "nothing was deployed", env = process.env) {
  console.log(`\n> ${label}`);
  const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: "inherit", env });
  if (result.status !== 0) {
    console.error(`\n✗ ${label} failed — ${failure}.`);
    process.exit(result.status ?? 1);
  }
}

function git(args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function runningProd() {
  try {
    const info = JSON.parse(readFileSync(RUNNING, "utf8"));
    return info && alive(info.pid) ? info : null;
  } catch {
    return null;
  }
}

function currentRelease() {
  try {
    const name = readFileSync(CURRENT, "utf8").trim();
    return name && existsSync(path.join(RELEASES, name)) ? name : null;
  } catch {
    return null;
  }
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message) => console.log(`[prod] ${message}`);

/**
 * The layout regression before a release (plan "tối ưu quy trình", giai đoạn 6): an offline build of the snapshot in
 * data/scratch/regress-data (no AI, nothing paid), compared with the last run that passed. Fewer golden shots matching,
 * more rule fights, or a fight nobody ordered stops the deploy; when it passes, this run is the new baseline. No
 * snapshot: skipped, said so. `--skip-regress` skips it on purpose.
 */
function regressGate(name) {
  const snapshot = path.join(ROOT, "data", "scratch", "regress-data");
  if (!existsSync(snapshot)) {
    log("no regression snapshot (npx tsx scripts/regress-snapshot.ts) — layout regression skipped");
    return;
  }
  const baselineFile = path.join(ROOT, "data", "scratch", "regress", "baseline.txt");
  const baseline = existsSync(baselineFile) ? readFileSync(baselineFile, "utf8").trim() : "";
  const label = `deploy-${name}`;
  const args = [binOf("tsx", "tsx"), "scripts/layout-regress.ts", "--label", label];
  if (baseline && existsSync(path.join(ROOT, "data", "scratch", "regress", `${baseline}.json`))) args.push("--compare", baseline, "--gate");
  run(`layout regression${baseline ? ` (against ${baseline})` : " (first run: becomes the baseline)"}`, args, "the build got worse — nothing was deployed (look at the list above; --skip-regress to deploy anyway)");
  mkdirSync(path.dirname(baselineFile), { recursive: true });
  writeFileSync(baselineFile, label);
}

function deploy() {
  if (!process.argv.includes("--skip-check")) {
    const tsc = binOf("typescript", "tsc");
    run("type check (server)", [tsc, "-p", "tsconfig.server.json", "--noEmit"]);
    run("type check (app)", [tsc, "-p", "tsconfig.app.json", "--noEmit"]);
  }

  const name = stamp();
  if (!process.argv.includes("--skip-regress")) regressGate(name);
  const dir = path.join(RELEASES, name);
  mkdirSync(dir, { recursive: true });
  try {
    run("build the frontend", [binOf("vite"), "build", "--outDir", path.join(dir, "dist"), "--emptyOutDir"]);
    console.log("\n> copy the code");
    for (const item of COPY) {
      const from = path.join(ROOT, item);
      if (!existsSync(from)) continue;
      cpSync(from, path.join(dir, item), {
        recursive: true,
        filter: (src) => !SKIP.has(path.basename(src)),
      });
    }
    symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "junction");
  } catch (err) {
    rmSync(path.join(dir, "node_modules"), { force: true });
    rmSync(dir, { recursive: true, force: true });
    throw err;
  }

  const commit = git(["rev-parse", "--short", "HEAD"]);
  const dirty = git(["status", "--porcelain"]) !== "";
  writeFileSync(
    path.join(dir, "release.json"),
    JSON.stringify({ name, commit, dirty, branch: git(["branch", "--show-current"]), deployedAt: new Date().toISOString() }, null, 2),
  );
  writeFileSync(CURRENT, name);
  prune(name);

  console.log(`\n✓ Deployed ${name} (${commit}${dirty ? " + uncommitted changes" : ""}).`);
  const prod = runningProd();
  if (prod) console.log(`  Prod (${prod.release}) switches to it as soon as nothing is running; the app window reloads.`);
  else console.log("  Start it with `npm run prod` or the Sunbee Studio app.");
}

/** Keeps the newest releases, the current one and the one a running prod uses. */
function prune(current) {
  const inUse = runningProd()?.release;
  const names = readdirSync(RELEASES).sort().reverse();
  for (const old of names.slice(KEEP_RELEASES)) {
    if (old === current || old === inUse) continue;
    // The junction goes first, so removing the folder can never walk into the checkout's node_modules.
    rmSync(path.join(RELEASES, old, "node_modules"), { force: true });
    rmSync(path.join(RELEASES, old), { recursive: true, force: true });
  }
}

/** Ends a process and everything it started (tsx's own child, the voice engine). */
function killTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

async function health() {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function start() {
  const first = currentRelease();
  if (!first) {
    console.error("No release yet — run `npm run prod:deploy` first.");
    process.exit(1);
  }
  const other = runningProd();
  if (other) {
    console.error(`Prod is already running (pid ${other.pid}, ${other.release}) on http://localhost:${other.port}.`);
    process.exit(1);
  }
  const python = path.join(DATA, "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

  let release = first;
  let child = null;
  let switching = false;
  let stopping = false;

  const launch = () => {
    const dir = path.join(RELEASES, release);
    const env = {
      ...process.env,
      NODE_ENV: "production",
      SUNBEE_RELEASE: release,
      SUNBEE_PORT: PORT,
      SUNBEE_DATA_DIR: DATA,
      SUNBEE_STATIC_DIR: path.join(dir, "dist"),
      SUNBEE_MODELS_DIR: process.env.SUNBEE_MODELS_DIR || path.join(DATA, "models"),
      ...(existsSync(python) && !process.env.SUNBEE_PYTHON ? { SUNBEE_PYTHON: python } : {}),
    };
    delete env.SUNBEE_BACKGROUND_JOBS;
    child = spawn(process.execPath, [binOf("tsx"), "server/index.ts"], { cwd: dir, env, stdio: ["ignore", "inherit", "inherit"] });
    writeFileSync(RUNNING, JSON.stringify({ pid: process.pid, port: Number(PORT), release, startedAt: new Date().toISOString() }));
    log(`${release} → http://localhost:${PORT}`);
    const mine = child;
    child.on("exit", (code, signal) => {
      if (switching || stopping || mine !== child) return;
      finish(code ?? (signal ? 1 : 0));
    });
  };

  const finish = (code) => {
    unwatchFile(CURRENT);
    try {
      if (JSON.parse(readFileSync(RUNNING, "utf8")).pid === process.pid) rmSync(RUNNING, { force: true });
    } catch {
      // already gone
    }
    process.exit(code);
  };

  /** Waits until nothing is running, then restarts the server on the new release. */
  const switchTo = async (next) => {
    switching = true;
    let told = 0;
    for (;;) {
      const status = await health();
      if (!status || !status.busy) break;
      if (Date.now() - told > 60_000) {
        log(`${next} is ready — waiting for ${status.busy} running job(s) to finish first`);
        told = Date.now();
      }
      await sleep(5000);
    }
    const old = child;
    const exited = new Promise((resolve) => (old.exitCode !== null ? resolve() : old.once("exit", resolve)));
    killTree(old);
    await exited;
    log(`switching ${release} → ${next}`);
    release = next;
    launch();
    switching = false;
    const latest = currentRelease();
    if (latest && latest !== release) void switchTo(latest);
  };

  launch();
  watchFile(CURRENT, { interval: 2000 }, () => {
    const next = currentRelease();
    if (next && next !== release && !switching) void switchTo(next);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      stopping = true;
      const done = child;
      if (done.exitCode !== null || done.signalCode !== null) finish(0);
      done.once("exit", () => finish(0));
      killTree(done);
    });
  }
}

/** The Windows desktop app, pointed at this checkout (its prod, its data/). */
function buildApp() {
  // electron-builder runs its downloaded tools as CommonJS .js files; inside this checkout ("type": "module") they
  // would be read as ES modules without this marker.
  const builderCache = path.join(DATA, "cache", "electron-builder");
  mkdirSync(builderCache, { recursive: true });
  writeFileSync(path.join(builderCache, "package.json"), '{ "type": "commonjs" }\n');
  run("build the desktop shell", [binOf("electron-vite"), "build"], "no app was built");
  run(
    "package the Windows app",
    [
      binOf("electron-builder"),
      "--win",
      `-c.extraMetadata.sunbeeProjectDir=${ROOT}`,
      // The window runs this checkout's server with the system Node; rebuilding native modules for Electron would
      // rebuild them inside the checkout's node_modules and break dev and prod.
      "-c.npmRebuild=false",
      "-c.directories.output=release/win",
    ],
    "no app was built",
    // Electron and NSIS downloads stay with Sunbee's data, not on C:.
    {
      ...process.env,
      ELECTRON_CACHE: path.join(DATA, "cache", "electron"),
      ELECTRON_BUILDER_CACHE: builderCache,
    },
  );
  console.log(`\n✓ Installer in ${path.join(ROOT, "release", "win")}`);
}

const command = process.argv[2];
if (command === "deploy") deploy();
else if (command === "app") buildApp();
else start();
