// Style trial (plan D7): paints one fixed Vietnamese street corner in a drawing style, through the AI queue only (no
// credit), on scratch data only, so a style can be judged before `enabled: true` in shared/code-styles.ts.
//
//   SUNBEE_DATA_DIR=data/scratch/<x> npx tsx scripts/code-video-style-trial.ts --style <id>
//
// The figures and world requests wait in the queue of that data dir. Answer them from a session: start a server on the
// same data dir (SUNBEE_DATA_DIR=data/scratch/<x> SUNBEE_PORT=4391 SUNBEE_BACKGROUND_JOBS=0 npx tsx server/index.ts) and
// use scripts/sunbee-queue-cli.ts with SUNBEE_MCP_URL=http://127.0.0.1:4391/mcp and the same SUNBEE_DATA_DIR.
// Writes data/scratch/style-trials/<id>/: full.png, base.png, one png per layer, src/ (the scripts) and report.json.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { PaintWorldOutput } from "../server/modules/world/tasks/paint-world.js";

const dataDir = process.env.SUNBEE_DATA_DIR ? resolve(process.env.SUNBEE_DATA_DIR) : "";
// Windows paths differ in the drive letter's case ("d:\…" from Git Bash's $PWD, "D:\…" from resolve()).
const folded = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);
if (!folded(dataDir).startsWith(folded(resolve("data", "scratch") + sep)))
  throw new Error("Chỉ chạy trên dữ liệu thử: đặt SUNBEE_DATA_DIR=data/scratch/<tên>.");
const at = process.argv.indexOf("--style");
const styleId = at >= 0 ? process.argv[at + 1] : undefined;

// Everything that opens the database comes after the check above.
await import("../server/load-env.js");
const { getDb } = await import("../server/services/db/client.js");
const { createUser } = await import("../server/services/db/users-repo.js");
const { getSettings, setSettings } = await import("../server/settings-store.js");
const { generateMcpToken } = await import("../server/services/mcp/token.js");
const { runTask, taskContextFor } = await import("../server/services/ai/task.js");
const { rulesFor } = await import("../server/modules/script/edit-skill-rules.js");
const { styleGuide } = await import("../server/modules/world/style-guide.js");
const { paintScript } = await import("../server/modules/code-video/paint.js");
const { figureSlugs, paintFiguresTask } = await import("../server/modules/world/tasks/paint-figures.js");
const { paintWorldTask, worldProblems } = await import("../server/modules/world/tasks/paint-world.js");
const { CODE_STYLES } = await import("../shared/code-styles.js");

const style = CODE_STYLES.find((s) => s.id === styleId);
if (!style) throw new Error(`--style <id>, một trong: ${CODE_STYLES.map((s) => s.id).join(", ")}`);

/** The words the trial asks the painter to write; each must come back exactly (NFC, case and spaces as asked). */
const ASKED = ["ĐIỆN THOẠI GIẢM 70%", "214"];
const ROSTER = [{ name: "Minh", look: "chàng trai 30 tuổi, tóc ngắn, kính tròn, áo thun cam, quần kaki" }];
const SCENE = {
  index: 1,
  visualDescription:
    "Một góc phố Việt Nam buổi sáng: vỉa hè, cột điện dây chằng chịt, một cửa hàng có biển hiệu lớn ĐIỆN THOẠI GIẢM 70%, " +
    "trên cửa kính dán một huy hiệu tròn số 214, Minh đứng trên vỉa hè nhìn biển hiệu.",
  narration: "Sáng nay Minh đi ngang cửa hàng điện thoại ở góc phố, thấy biển giảm bảy mươi phần trăm.",
  characters: [{ name: "Minh", action: "đứng nhìn biển hiệu" }],
};

// The scratch user: its AI source stays the queue ("desktop"), so nothing here spends API credit.
const db = getDb();
let user = db.prepare("SELECT id FROM users ORDER BY created_at LIMIT 1").get() as { id: string } | undefined;
user ??= createUser("trial@test.local", "Trial", "password-123");
if (!getSettings(user.id).mcpToken) setSettings(user.id, { mcpEnabled: true, mcpToken: generateMcpToken() });
const ctx = taskContextFor(user.id);
if (ctx.aiSource !== "desktop") throw new Error(`Thử phong cách chỉ qua hàng đợi (nguồn AI "desktop"); dữ liệu này đặt "${ctx.aiSource}".`);

const out = resolve("data", "scratch", "style-trials", style.id);
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "src"), { recursive: true });
const guide = styleGuide(style.painter);
const rules = rulesFor("world", "code");
const seconds = (from: number) => Math.round((Date.now() - from) / 100) / 10;
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
console.log(`Thử ${style.id} (họa sĩ ${style.painter}): các yêu cầu đang chờ trong hàng đợi của ${dataDir}.`);

let started = Date.now();
const figures = (await runTask(paintFiguresTask, { roster: ROSTER, painter: style.painter, guide, rules, note: null, provider: "claude" }, ctx)).source;
const figuresSeconds = seconds(started);
writeFileSync(join(out, "src", "figures.py"), figures);

// As the world step does: a script the painter can't run is asked again once, with the painter's error.
const attempts: { aiSeconds: number; paintSeconds: number | null; guardProblems: string[]; error: string | null }[] = [];
let previous: { script: string; problem: string } | null = null;
let result: { layers: { id: string; what: string }[]; painted: Awaited<ReturnType<typeof paintScript>> } | null = null;
for (let attempt = 1; attempt <= 2 && !result; attempt++) {
  started = Date.now();
  const answer: PaintWorldOutput = await runTask(
    paintWorldTask,
    {
      place: "Góc phố Việt Nam",
      scenes: [SCENE],
      figures: ROSTER.map((r, i) => ({ name: r.name, fn: figureSlugs(ROSTER.map((x) => x.name))[i]! })),
      settingDetails: [],
      width: 1920,
      height: 1080,
      painter: style.painter,
      guide,
      rules,
      note: null,
      previous,
      provider: "claude",
    },
    ctx,
  );
  const aiSeconds = seconds(started);
  writeFileSync(join(out, "src", "world.py"), answer.script);
  started = Date.now();
  try {
    const painted = await paintScript(join(out, "src", "world.py"), out, { layers: answer.layers.map((l) => l.id), painter: style.painter });
    attempts.push({ aiSeconds, paintSeconds: seconds(started), guardProblems: worldProblems(answer), error: null });
    result = { layers: answer.layers, painted };
  } catch (err) {
    attempts.push({ aiSeconds, paintSeconds: null, guardProblems: worldProblems(answer), error: errorMessage(err) });
    previous = { script: answer.script, problem: errorMessage(err) };
  }
}

const same = (a: string, b: string) => a.normalize("NFC").trim() === b.normalize("NFC").trim();
const report = {
  style: style.id,
  painter: style.painter,
  figuresSeconds,
  attempts,
  painted: Boolean(result),
  layers: result?.layers ?? [],
  boxes: result?.painted.boxes ?? {},
  texts: (result?.painted.texts ?? []).map((t) => ({ ...t, asked: ASKED.some((w) => same(w, t.words)) })),
  asked: ASKED.map((words) => ({ words, found: (result?.painted.texts ?? []).some((t) => same(words, t.words)) })),
};
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
console.log(
  result
    ? `Xong: ${join(out, "full.png")} — chữ: ${report.asked.map((a) => `${a.words} ${a.found ? "✓" : "✗"}`).join(", ")}`
    : `Họa sĩ không vẽ được: ${attempts.at(-1)?.error}`,
);
process.exit(result ? 0 : 1);
