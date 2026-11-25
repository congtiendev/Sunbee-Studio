import { app, dialog, type BrowserWindow } from "electron";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * "Project mode": the installed app is a window onto a Sunbee checkout's prod (`npm run prod`, see scripts/prod.mjs) —
 * the checkout's data/, its frozen release, and every `npm run prod:deploy` shows up here after a reload. The checkout
 * is the one the app was built from (`npm run prod:app` writes it into package.json as `sunbeeProjectDir`), or one
 * picked once and remembered. A build without it (`npm run package:win` for other machines) keeps its own server.
 */

interface Health {
  ok: boolean;
  release: string | null;
  busy: number;
}

const configFile = () => join(app.getPath("userData"), "sunbee-project.json");
const isProject = (dir: string) =>
  existsSync(join(dir, "scripts", "prod.mjs")) && existsSync(join(dir, "data", "prod", "current.txt"));

function savedProject(): string | undefined {
  try {
    return (JSON.parse(readFileSync(configFile(), "utf8")) as { projectDir?: string }).projectDir;
  } catch {
    return undefined;
  }
}

function builtInProject(): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(app.getAppPath(), "package.json"), "utf8")) as { sunbeeProjectDir?: string };
    return pkg.sunbeeProjectDir;
  } catch {
    return undefined;
  }
}

/**
 * The checkout to open, `null` for a build that runs its own server. Asks for the folder when the remembered one
 * has no prod release; quits when the user gives none.
 */
export async function chooseProjectDir(): Promise<string | null> {
  const candidates = [process.env.SUNBEE_PROJECT_DIR, savedProject(), builtInProject()];
  const found = candidates.find((dir): dir is string => !!dir && isProject(dir));
  if (found) return found;
  const wanted = candidates.find((dir): dir is string => !!dir);
  if (!wanted) return null;

  const { response } = await dialog.showMessageBox({
    type: "warning",
    title: "Sunbee Studio",
    message: "Chưa thấy bản prod của dự án Sunbee",
    detail: `${wanted}\n\nChạy "npm run prod:deploy" trong thư mục dự án rồi mở lại app, hoặc chọn thư mục dự án khác.`,
    buttons: ["Chọn thư mục dự án…", "Thoát"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) {
    const picked = await dialog.showOpenDialog({ defaultPath: wanted, properties: ["openDirectory"] });
    const dir = picked.filePaths[0];
    if (!picked.canceled && dir && isProject(dir)) {
      mkdirSync(dirname(configFile()), { recursive: true });
      writeFileSync(configFile(), JSON.stringify({ projectDir: dir }, null, 2));
      return dir;
    }
    if (dir) dialog.showErrorBox("Sunbee Studio", `${dir}\n\nkhông có bản prod (data/prod/current.txt).`);
  }
  app.exit(0);
  return null;
}

async function health(url: string): Promise<Health | null> {
  try {
    const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok ? ((await res.json()) as Health) : null;
  } catch {
    return null;
  }
}

function runningPort(dir: string): number | null {
  try {
    const info = JSON.parse(readFileSync(join(dir, "data", "prod", "running.json"), "utf8")) as { pid: number; port: number };
    process.kill(info.pid, 0);
    return info.port;
  } catch {
    return null;
  }
}

const LOADING_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(
  `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:#101828;color:#d0d5dd;font:15px system-ui">Đang mở Sunbee…</body>`,
)}`;

let started: { child: ChildProcess; dir: string } | null = null;

/** Opens the checkout's prod in `win`, starting it when it isn't running; reloads when a new release takes over. */
export async function openProject(dir: string, win: BrowserWindow): Promise<void> {
  void win.loadURL(LOADING_PAGE);
  const port = runningPort(dir) ?? Number(process.env.SUNBEE_PROD_PORT ?? 4400);
  const url = `http://localhost:${port}`;

  if (!(await health(url))) {
    const logFile = join(dir, "data", "prod", "app.log");
    const out = openSync(logFile, "a");
    // The system Node, like `npm run prod`: the checkout's native modules (better-sqlite3) are built for it.
    const child = spawn("node", [join(dir, "scripts", "prod.mjs")], {
      cwd: dir,
      windowsHide: true,
      stdio: ["ignore", out, out],
    });
    started = { child, dir };
    const failed = new Promise<string>((resolve) => {
      child.once("error", (err) => resolve(err.message));
      child.once("exit", (code) => resolve(`prod stopped (exit ${code})`));
    });
    const deadline = Date.now() + 180_000;
    let problem: string | null = null;
    void failed.then((message) => (problem = message));
    while (!(await health(url))) {
      if (problem || Date.now() > deadline) {
        dialog.showErrorBox("Sunbee Studio", `Không mở được Sunbee: ${problem ?? "quá thời gian chờ"}\n\nXem ${logFile}`);
        app.exit(1);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  let release = (await health(url))?.release ?? null;
  win.setTitle(`Sunbee Studio${release ? ` — ${release}` : ""}`);
  void win.loadURL(url);

  // `npm run prod:deploy` → prod switches when idle → this window reloads onto the new release.
  const timer = setInterval(() => {
    void health(url).then((status) => {
      if (!status || status.release === release || win.isDestroyed()) return;
      release = status.release;
      win.setTitle(`Sunbee Studio${release ? ` — ${release}` : ""}`);
      win.reload();
    });
  }, 4000);
  win.on("closed", () => clearInterval(timer));
}

/** Stops prod on quit, but only when this window started it (a prod started in a terminal keeps running). */
export function stopProject(): void {
  if (!started) return;
  const { child, dir } = started;
  started = null;
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
  // A forced stop skips prod's own clean-up of the marker the dev server reads.
  const marker = join(dir, "data", "prod", "running.json");
  try {
    if ((JSON.parse(readFileSync(marker, "utf8")) as { pid: number }).pid === child.pid) rmSync(marker, { force: true });
  } catch {
    // no marker
  }
}
